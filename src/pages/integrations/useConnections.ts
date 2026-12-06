import { useMemo } from "react";
import {
  useGetIntegrations,
  type Integration,
  type IntegrationCategory,
  type IntegrationRole,
} from "../../entities/integrations";
import { usePartners, type Partner } from "../../entities/partners";
import { CONNECTION_TYPES, type ConnectionField, type ConnectionKind } from "./connections";
import type { SilentErrorOption } from "../../shared/lib/queryErrorEvents";

/**
 * IKKI RO'YXATNI BITTA RO'YXATGA QO'SHISH.
 *
 * Elchi'da tashqi tizim IKKI xil jadvalda saqlanadi:
 *
 *   `partners`               — bizga API orqali ulanadiganlar (inbound).
 *                              Kalit BIZDAN chiqadi, webhook BIZ yuboramiz.
 *   `external_integrations`  — biz ulanadiganlar (outbound). Kalit ULARDA,
 *                              so'rovni BIZ yuboramiz.
 *
 * Bu texnik jihatdan to'g'ri ajratim, lekin FOYDALANUVCHI uchun ikkisi ham
 * bitta ish: "tashqi tizim bilan ulanishni sozlash". Ikki sahifa, ikki forma,
 * ikki terminologiya — tartibsizlik. Shu hook ularni bitta ro'yxatga
 * keltiradi; backend o'zgarmaydi.
 *
 * ⚠️ `uid` — `kind:id` shaklida. Ikki jadvalda id'lar mustaqil ketadi, ya'ni
 * `partners.id = 1` va `external_integrations.id = 1` bir vaqtda bo'lishi
 * mumkin. Faqat `id` bo'yicha tanlasak, ro'yxatda bir bosishda IKKI ulanish
 * belgilanib qolardi.
 */
export interface Connection {
  /** `partner:7` yoki `integration:12` — ro'yxatdagi noyob kalit. */
  uid: string;
  kind: ConnectionKind;
  id: string;
  name: string;
  role: IntegrationRole;
  category: IntegrationCategory;
  is_active: boolean;
  /**
   * Ikkinchi qatorda ko'rsatiladigan qisqa ma'lumot — ulanish holatini
   * ro'yxatdan turib bilish uchun (manzil, oxirgi sinxron va h.k.).
   */
  subtitle: string;
  /** Asl yozuv — panel undan turga xos maydonlarni o'qiydi. */
  raw: Partner | Integration;
}

/** Buyurtma manbasi (sayt / CRM): «biz ulanamiz» turi, rol — `source`. */
export const isSiteSource = (c: Pick<Connection, "kind" | "role">): boolean =>
  c.kind === "integration" && c.role === "source";

const partnerToConnection = (p: Partner): Connection => ({
  uid: `partner:${p.id}`,
  kind: "partner",
  id: String(p.id),
  name: p.name,
  /**
   * Hamkor — DOIM `source`: u bizga buyurtma beradi. `partners` jadvalida
   * `role` ustuni yo'q va kerak ham emas, chunki bu jadvalning ma'nosi
   * aynan shu.
   */
  role: "source",
  category: "marketplace",
  is_active: Boolean(p.is_active),
  subtitle: p.webhook_url ? p.webhook_url : "webhook manzili yo'q — status qaytmaydi",
  raw: p,
});

const integrationToConnection = (i: Integration): Connection => ({
  uid: `integration:${i.id}`,
  kind: "integration",
  id: String(i.id),
  name: i.name,
  // Eski yozuvlarda maydon yo'q — migratsiya `carrier`/`cargo` qo'yadi.
  role: i.role ?? "carrier",
  category: i.category ?? "cargo",
  is_active: Boolean(i.is_active),
  subtitle: i.base_url || i.api_url || i.slug || "—",
  raw: i,
});

/**
 * Barcha ulanish — bitta ro'yxatda.
 *
 * Ikki so'rov PARALLEL ketadi (react-query o'zi shunday qiladi). Biri
 * yiqilsa ikkinchisi ko'rinishda qoladi: ro'yxat butunlay bo'sh bo'lib
 * qolishdan ko'ra yarmini ko'rsatish yaxshi, va xato alohida bildiriladi.
 */
/**
 * `silentError` — konsol xatoni o'zi chizadi (`ErrorState` / qismiy ogohlantirish), global xabar takrorlanmaydi.
 * Bayroqsiz iste'molchi (manba tanlash) uchun xulq o'zgarmagan.
 *
 * `enabled` — ixtiyoriy (sukut `true`). Ikkala ro'yxat (`admin/partners`, `integrations`) backendda faqat
 * SUPERADMIN va ADMIN ga ochiq: manba tanlash sahifasi menejer va registratorda so'ramaydi (aks holda ikkita
 * 403 global xato xabari chiqardi), ro'yxat esa bo'sh qoladi.
 */
export const useConnections = (options?: SilentErrorOption & { enabled?: boolean }) => {
  const partnersQuery = usePartners(options);
  // `limit: 100` — ulanishlar soni kichik; sahifalash bu ekranda ortiqcha
  // murakkablik bo'lardi.
  const integrationsQuery = useGetIntegrations({ limit: 100 }, options);

  const connections = useMemo<Connection[]>(() => {
    const partners = (partnersQuery.data ?? []).map(partnerToConnection);
    const integrations = (integrationsQuery.data?.data?.items ?? []).map(integrationToConnection);
    return [...partners, ...integrations];
  }, [partnersQuery.data, integrationsQuery.data]);

  return {
    connections,
    isLoading: partnersQuery.isLoading || integrationsQuery.isLoading,
    /** Ikkalasi ham yiqilgan bo'lsa — ro'yxat umuman yo'q. */
    isError: partnersQuery.isError && integrationsQuery.isError,
    /** Qismiy xato — ro'yxat to'liq emas, buni aytish kerak. */
    partialError: partnersQuery.isError !== integrationsQuery.isError,
    /** Qaysi ro'yxat olinmadi — tablar o'z manbasining xatosini ko'rsatadi (hamkorlar / integratsiyalar). */
    partnersError: partnersQuery.isError && !partnersQuery.data,
    integrationsError: integrationsQuery.isError && !integrationsQuery.data,
    // `refetch` react-query'da `enabled` ga qaramaydi — o'chiq so'rov (masalan menejer/registratorda, ikkalasi
    // ham faqat superadmin/admin uchun) qo'lda ham yuborilmaydi (403 bo'lmasin).
    refetch: () => {
      if (options?.enabled === false) return;
      void partnersQuery.refetch();
      void integrationsQuery.refetch();
    },
  };
};

/**
 * Ulanish uchun mos MAYDON ro'yxatini topadi.
 *
 * Nega bu yerda: uni ikki panel (Sozlamalar, Xavfsizlik) va Konsol sarlavhasi
 * ishlatadi. Panel ichida qolsa, ikkinchisi nusxa ko'chirardi va registrga
 * yangi maydon qo'shilganda bittasi eskirib qolardi.
 */
export const fieldsFor = (c: Connection): ConnectionField[] => {
  const match =
    CONNECTION_TYPES.find(
      (t) => t.kind === c.kind && t.role === c.role && t.category === c.category,
    ) ??
    // Aniq mos kelmasa — ayni YO'NALISHdagi birinchi tur. Maydonlar yo'nalish
    // bo'yicha bir xil, farq faqat tasnifda.
    CONNECTION_TYPES.find((t) => t.kind === c.kind);
  return match?.fields ?? [];
};

/**
 * Ulanish ISHLASHGA sozlanganmi.
 *
 * ⚠️ YAGONA QOIDA. Bu javob uch joyda ishlatiladi (Manzara jadvali, Konsol
 * chap ustuni, holat nuqtasi) va ular AYNI qoidaga tayanishi shart — aks
 * holda bir ekranda "sozlangan", boshqasida "e'tibor kerak" ko'rinardi.
 *
 * Savol YO'NALISHGA qarab boshqa:
 *   inbound  — webhook manzili bormi (bo'lmasa hodisa hech qayerga ketmaydi)
 *   outbound — API manzili bormi (bo'lmasa so'rov yuborib bo'lmaydi)
 */
/**
 * YETISHMAYOTGAN SOZLAMALAR — nima to'ldirilmagani, o'zbekcha.
 *
 * ⚠️ NEGA `isConfigured` DAN AJRATILDI. Ikki ekran AYNI savolga boshqa
 * javob berardi: usta oxirida "Ulanish yaratildi, endi kuzatish mumkin"
 * deb yozardi, ro'yxatdagi karta esa AYNI ulanishni "E'tibor kerak" deb
 * ko'rsatardi. Operator qaysi biriga ishonishni bilmasdi.
 *
 * Endi ikkisi ham SHU funksiyadan kelib chiqadi: karta bo'sh/bo'sh emasligiga
 * qaraydi, usta esa ro'yxatning O'ZINI ko'rsatadi — ya'ni "nima qoldi" degan
 * savolga javob beradi.
 */
export const missingForReady = (input: {
  kind: "partner" | "integration";
  role?: string;
  raw: Record<string, unknown>;
}): string[] => {
  /* ⚠️ Qaytariladigan qiymatlar — MATN EMAS, i18n KALITLARI. */
  const { kind, role, raw } = input;
  const gaps: string[] = [];

  if (kind === "partner") {
    if (!raw.webhook_url) {
      gaps.push("gapWebhookUrl");
    }
    return gaps;
  }

  // API manzili — barcha chiquvchi ulanish uchun eng kam shart.
  if (!raw.base_url && !raw.api_url) {
    gaps.push("gapApiUrl");
  }

  /**
   * ⚠️ ROLGA XOS SHARTLAR (audit M2).
   *
   * Ilgari FAQAT `base_url` tekshirilardi va kargo YASHIL ko'rinardi —
   * aslida esa ishlamasdi: `dispatchShipment` `dispatch_config.endpoint`
   * bo'lmasa 400 beradi, `receiveWebhook` esa `webhook_secret` bo'lmasa 401
   * `not_configured` qaytaradi.
   *
   * Yashil nuqta "ishlaydi" degan ma'noni beradi. Ishlamaydigan ulanishni
   * yashil ko'rsatish eng yomon holat: operator muammoni posilka
   * jo'natilmaganda biladi, sababni esa qidirib topishi kerak.
   */
  const cfg = raw.dispatch_config as { endpoint?: string } | null | undefined;

  if (role === "carrier") {
    // Kargo posilka OLADI (dispatch) va status QAYTARADI (webhook).
    if (!cfg?.endpoint) {
      gaps.push("gapDispatchEndpoint");
    }
    if (!raw.has_webhook_secret) {
      gaps.push("gapWebhookSecretCargo");
    }
  } else if (role === "payment") {
    // To'lov tizimi faqat kiruvchi: imzo sekreti bo'lmasa hodisa rad etiladi.
    if (!raw.has_webhook_secret) {
      gaps.push("gapWebhookSecretPayment");
    }
  } else if (role === "source") {
    /**
     * Buyurtma KELADIGAN ulanish: `market_id` bo'lmasa import 400 beradi
     * (`receiveExternalOrders` → `integration.market_id is required`).
     */
    if (!raw.market_id) {
      gaps.push("gapMarketLink");
    }
  }

  return gaps;
};

/** Ulanish ishlashga tayyormi — `missingForReady` ustidagi yupqa qobiq. */
export const isConfigured = (c: Connection): boolean =>
  missingForReady({
    kind: c.kind,
    role: c.role,
    raw: c.raw as Record<string, unknown>,
  }).length === 0;
