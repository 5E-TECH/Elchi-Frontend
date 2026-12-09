// dizayn-v2: superadmin-neworders-incoming-scan, admin-neworders-incoming-scan, manager-new-orders-incoming-scan, registrator-new-orders-incoming-scan, superadmin-neworders-incoming-scan-undo, admin-neworders-incoming-scan-undo, manager-new-orders-incoming-scan-undo, registrator-new-orders-incoming-scan-undo, superadmin-neworders-incoming-scan-partial, admin-neworders-incoming-scan-partial, manager-new-orders-incoming-scan-partial, registrator-new-orders-incoming-scan-partial, superadmin-neworders-incoming-scan-partial-confirm-dialog, admin-neworders-incoming-scan-partial-confirm-dialog, manager-new-orders-incoming-scan-partial-confirm-dialog, registrator-new-orders-incoming-scan-partial-confirm-dialog
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { Check, Circle, Clock, Inbox, Info, RefreshCw, TriangleAlert } from "lucide-react";
import type { RootState } from "../../app/config/store";
import { canReceiveExternalOrders } from "../../app/lib/access";
import { extractScannerToken, latinizeKeyboardLayout, normalizeScanKey, scanKeyCandidates } from "../../shared/lib/scanToken";
// `shared/components/ScanFeedbackOverlay` ham aynan shu joydan import qiladi —
// ovozli/vizual qaytarma app darajasida mount qilingan, shu bois bu sahifadan
// ham ishlaydi.
import { playScanFeedback } from "../../shared/lib/scanner/feedback";
import { useScanTarget, type ScanTargetListItem } from "../../shared/lib/scanner/scanTargets";
import { useKeyboardScanner } from "../../shared/lib/useKeyboardScanner";
import { useScannerListening } from "../../shared/lib/useScannerListening";
import { getBackendErrorMessage } from "../../shared/lib/backendError";
import { getErrorStatus } from "../../shared/lib/errorKind";
import { cx } from "../../shared/lib/cx";
import { formatTimeLocalized } from "../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../shared/lib/formatMoney";
import { notify } from "../../shared/lib/notify";
import {
  fetchExternalBatchScan,
  sourceLabel,
  useIncomingExternalOrders,
  useIncomingSources,
  useReceiveByScan,
  type IncomingOrder,
} from "../../entities/incoming-orders";
import { isOrderReceiveClosedError, useOrderIntake } from "../../entities/order-intake";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  QueryBoundary,
  Skeleton,
  SkeletonTable,
  TONE_SOFT,
  useConfirm,
} from "../../shared/ui/primitives";
import {
  bagProgressIndex,
  bagProgressOf,
  countBags,
  countReceivedByBag,
  districtName,
  findByScanKeys,
  indexByBatch,
  indexByToken,
  keepScannedInList,
  orderLabel,
  parcelToken,
  partialBagsInScan,
} from "./lib";
import { applyScanDraft, readScanDraft, writeScanDraft } from "./scanDraft";
import IncomingTable from "./ui/IncomingTable";
import PartialBagsAlert from "./ui/PartialBagsAlert";
import ScanInput from "./ui/ScanInput";
import { ScanMessage, type ScanMessageData, type ScanMessageUndo } from "./ui/ScanMessage";

/**
 * Bu ekranga kimlar kira oladi — `canReceiveExternalOrders` (route guard va qobiqdagi «Kiruvchi posilkalar»
 * tabi bilan BIR XIL): superadmin, admin, registrator va `intake` li menejer (HQ · PICKUP · HYBRID).
 *
 * ⚠️ ROL O'ZI YETARLI EMAS. Backend menejer va registratorni O'Z FILIALI bilan
 * cheklaydi (`resolveReceiveBranchScope`): begona filial buyurtmasi bo'lsa
 * butun so'rov rad etiladi, filiali yo'q xodim esa hech nima qabul qila
 * olmaydi. Bu yerdagi shart faqat ekranni ko'rsatadi — haqiqiy chegara
 * serverda.
 */

/** «Olib tashlandi» xabari — bitta `id` (ketma-ket olib tashlashda yangisi eskisining o'rnida), 5 soniya (ega S4). */
const UNSCAN_TOAST_ID = "incoming-unscan";
const UNSCAN_TOAST_MS = 5000;

/** Bundan qisqa qiymat fokussiz yo'lda skan emas, odam bosgan tugma (`useOrderQrScanner` dagi chegara). */
const KEYBOARD_SCAN_MIN_LENGTH = 6;

/** `.el-overline` · `.el-stat-value` · `.el-stat-unit` (CODE-MAP 0.2, 2.4). */
const OVERLINE = "text-xs font-semibold uppercase tracking-[.05em] text-text-muted";
const STAT_VALUE = "m-0 whitespace-nowrap text-[28px] leading-9 font-bold tracking-[-.01em] text-text";
const STAT_UNIT = "ml-1 text-sm font-semibold tracking-normal text-text-muted";

/** Muvaffaqiyatli skan xabarining kulrang davomi: «Rustam Jo'rayev, Olmazor tumani». */
const orderDetail = (order: IncomingOrder) =>
  [order.customer?.name, districtName(order)].filter((part) => part && part !== "—").join(", ") || undefined;

/** Ochiq skaner sahifasida kiruvchi ro'yxatni yangilash oralig'i (skan auditi #12/#102). */
const INCOMING_LIST_POLL_MS = 30_000;

/**
 * HAMKORDAN KELGAN BUYURTMALARNI SKANERLAB QABUL QILISH (HQ).
 *
 * Nima uchun kerak: tashqi tizim Partner API orqali posilka yaratganda
 * buyurtma bizda `new` holatida paydo bo'ladi, lekin JISMONAN hali yetib
 * kelmagan. Operator posilkalarni qo'lida ushlab QR'ini skanerlaydi — shunda
 * tizimdagi yozuv bilan haqiqiy posilka mos kelishi TASDIQLANADI va faqat
 * skanerlangan buyurtmalar qabul qilinadi.
 *
 * ⚠️ EKRAN BITTA MANBAGA BOG'LANGAN (`:marketId`). Ilgari u BARCHA tashqi
 * buyurtmani aralash ko'rsatardi: operator qo'lida bir manbaning qopi turib,
 * ro'yxatda boshqasining posilkasini ham ko'rardi va "topilmadi" xabari
 * nimani bildirishi tushunarsiz bo'lardi. Manba `/new-orders/incoming`
 * sahifasida tanlanadi.
 *
 * DIZAYN QARORI — skan har safar serverga so'rov YUBORMAYDI. Ro'yxat bir marta
 * yuklanadi va skanerlangan token ro'yxatdagi `qr_code_token` bilan solishtiriladi.
 * Sabab: (a) skaner tez ishlaydi, har skanda so'rov kutish operatorni sekinlashtiradi;
 * (b) bu ro'yxatda YO'Q posilkani tasodifan qabul qilishning oldini oladi.
 *
 * KO'RINISH (dizayn v2, maket `superadmin-neworders-incoming-scan`): o'z sarlavhasi
 * («← Kiruvchi posilkalar» · manba nomi, qobiq tablarisiz), «Skanerlash» kartasi (USB skaner
 * maydoni, «Kelgan» / «Skanerlangan», chiziq, oxirgi skan natijasi) va «Kelgan posilkalar»
 * jadvali. «Qabul qilish» har kenglikda yagona asosiy tugma, telefonda ham skaner maydoni ko'rinadi.
 *
 * USB SKANER (`tizim-scanner`: doim tinglaydi, fokusdan qat'i nazar; eo3eeJxs). Fokus maydonda bo'lsa kod maydonga
 * yoziladi va `ScanInput` yuboradi, boshqa joyda bo'lsa bosishlarni `useKeyboardScanner` tutadi, ikkalasi bitta
 * `handleScan` ga tushadi. Modal ochiq yoki boshqa maydonga matn yozilayotganda skaner ushlanmaydi va «USB skaner
 * tayyor» belgisi ham ko'rinmaydi (`useScannerListening`).
 *
 * KAMERA (Trello v1eLN2tV 2-bosqich; maketlar `superadmin-neworders-incoming-scan-camera`,
 * `manager-new-orders-incoming-scan-camera`): sahifada kamera tugmasi yo'q — markaziy «Skaner» tugmasi
 * (desktopda «Skanerlash») shu sahifaning maqsadini ochadi. Kamera o'qigan kod `ScanInput` dagi AYNAN
 * `handleScan` ga tushadi (faqat belgilaydi, qabul — sahifadagi «Qabul qilish»). Kamera ichida manba
 * almashtiriladi (`/new-orders/incoming/:id`, kamera ochiq qoladi); qop to'liq emas bo'lsa — ogohlantirish.
 *
 * CHALA QOP (DamKku7C, ega S2 · S3 · S5, maketlar `*-incoming-scan-partial`, `*-partial-confirm-dialog`): sonlar —
 * backend `meta.batches` (ilgari qabul qilinganlar + kutayotganlar), frontend o'zi sanamaydi: ro'yxatda faqat `new`
 * posilkalar bor va ilgari bittalab qabul qilingan a'zo soxta kamomad bo'lib ko'rinardi. Hamkor hajmni aytmagan
 * qopda ogohlantirish yo'q. Chala qop QR'i — sariq xabar va xato ovozi, to'liq qop — yashil. Qabulda tasdiq yetarli:
 * yetishmagan posilka kutilayotgan bo'lib qoladi, hamkorga avtomatik xabar yo'q.
 */
const IncomingOrdersPage = () => {
  const { t, i18n } = useTranslation("common");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const navigate = useNavigate();
  const { marketId } = useParams<{ marketId: string }>();
  const allowed = useSelector(canReceiveExternalOrders);
  const confirm = useConfirm();
  const userId = useSelector((state: RootState) => state.user.user?.id ?? null);

  const inputRef = useRef<HTMLInputElement>(null);
  const listening = useScannerListening(inputRef);
  /**
   * ⚠️ ID VA TOKEN IKKISI HAM SAQLANADI.
   *
   * `scannedIds` — faqat EKRAN uchun (qaysi qator belgilandi).
   * `scannedTokens` — SERVERGA yuboriladi.
   *
   * Ilgari serverga `order_ids` ketardi, ya'ni skanerlash dalili faqat
   * frontendda edi va darvozani chetlab o'tish mumkin bo'lardi (audit K2).
   * Endi token serverga boradi va u o'zi buyurtmaga moslaydi.
   */
  const [scannedIds, setScannedIds] = useState<Set<string>>(new Set());
  const [scannedTokens, setScannedTokens] = useState<string[]>([]);
  const [message, setMessage] = useState<ScanMessageData | null>(null);
  /**
   * Oxirgi qop skani: qop a'zolari va qopdagi jami posilka. «Qopda yetishmaydi N» shundan har renderda hisoblanadi —
   * kamerada qopdagi posilka «Bekor qilish» bilan olinsa ham son to'g'ri qoladi.
   */
  const [lastBag, setLastBag] = useState<{ memberIds: string[]; total: number } | null>(null);
  /** Qop skani belgilagan posilka tokenlari — qabul xabarida «Qop bo'yicha qabul qilindi» (r8EGkLrP). */
  const [bagTokens, setBagTokens] = useState<ReadonlySet<string>>(new Set());
  const bagShortage = lastBag
    ? Math.max(0, lastBag.total - lastBag.memberIds.filter((id) => scannedIds.has(id)).length)
    : 0;

  /**
   * ⚠️ `market_id` — manba filtri. Hamkor posilka yaratganda `elchi_market_id`
   * MAJBURIY, ya'ni Elchi modelida kiruvchi buyurtma aynan shu marketning
   * buyurtmasi bo'ladi. Buyurtma yozuvida "qaysi tashqi tizimdan keldi"
   * degan alohida maydon yo'q, shu bois guruhlash kaliti ham shu.
   */
  const query = useIncomingExternalOrders(
    {
      status: "new",
      market_id: marketId,
    },
    // Skan auditi #12/#102: ochiq sahifada ro'yxat o'zi yangilanadi (belgilar `keepScannedInList` bilan saqlanadi).
    { refetchInterval: allowed ? INCOMING_LIST_POLL_MS : false },
  );

  // Sarlavhada manba nomi ko'rinishi kerak — operator qaysi qopni
  // skanerlayotganini ekrandan tasdiqlab olsin.
  const sources = useIncomingSources();
  const source = (sources.data ?? []).find((s) => s.market_id === marketId);
  const receiveByScan = useReceiveByScan();
  // «Kun tartibi» (Ops, 2026-11-10): qabul chegarasi o'tgan — kun almashguncha «Qabul qilish» o'chiq (backend ham
  // `409 ORDER_RECEIVE_CLOSED`). Skanerlash faqat belgilaydi — ishlayveradi, belgilar qoralamada qoladi.
  const { t: tNewOrders } = useTranslation("newOrders");
  const intake = useOrderIntake({ enabled: allowed });
  /**
   * ⚠️ qop-1 (2026-12-09): «Kunlik chegaraga bo'ysunmaydi» hamkor (ega P0-3 — Rizo). Ilgari tugma manbaga qaramay
   * o'chardi va so'rov umuman ketmasdi — backend ozodligi (`isScanExempt`) ekrandan HECH QACHON ishlamasdi. Endi ozod
   * manbada tugma ochiq; yakuniy qaror baribir serverda (aralash qop — 409, pastdagi xato yo'li).
   */
  const sourceExempt = source?.intake_cutoff_exempt === true;
  const receiveClosed = allowed && intake.receiveClosed && !sourceExempt;
  const exemptWhileClosed = allowed && intake.receiveClosed && sourceExempt;
  const refetchIntake = intake.query.refetch;

  const orders = useMemo(() => query.data?.items ?? [], [query.data]);
  const total = query.data?.total ?? orders.length;
  // So'rov yiqilganda bo'sh massiv "posilka kelmagan" bilan bir xil ko'rinib
  // qolmasligi kerak — buzuq tizim va bo'sh ro'yxat alohida ko'rsatiladi.
  const listFailed = query.isError && orders.length === 0;
  const listStale = query.isError && orders.length > 0;
  // Raqamlar faqat ro'yxat bor bo'lsa: yuklanish va xato paytida «0» yolg'on bo'lardi — «—».
  const listReady = !query.isLoading && !listFailed;
  // Server javob bergan bo'lsa uning sababi ko'rsatiladi; tarmoq xatosi yoki
  // timeout'da esa axios'ning inglizcha "Network Error" matni o'rniga
  // tushunarli xabar (`ErrorState` turi bo'yicha).
  const hasServerResponse = Boolean((query.error as { response?: unknown } | null)?.response);
  const listErrorReason = hasServerResponse ? getBackendErrorMessage(query.error) : undefined;

  /** Skan kaliti → qop a'zolari / buyurtma. Har skanda qayta qurilmaydi. */
  const byBatch = useMemo(() => indexByBatch(orders), [orders]);
  const byToken = useMemo(() => indexByToken(orders), [orders]);

  /** Qop tokeni → hisobi («2/3», chala qop). */
  const bags = useMemo(() => bagProgressIndex(query.data?.batches ?? []), [query.data]);
  const partialBags = useMemo(() => [...bags.values()].filter((bag) => bag.missing > 0), [bags]);

  /** Id → buyurtma (oxirgi skan xabaridagi «Olib tashlash» uchun). */
  const byId = useMemo(() => new Map(orders.map((order) => [order.id, order] as const)), [orders]);

  // Sahifa ochilganda kod maydonda ko'rinib tursin. Fokus boshqa joyga o'tsa ham skan yo'qolmaydi (`useKeyboardScanner`).
  useEffect(() => {
    if (allowed) inputRef.current?.focus();
  }, [allowed]);

  /**
   * Ro'yxat yangilanganda («Yangilash», qabuldan keyin, oynaga qaytish) skan belgilari SAQLANADI — faqat yangi
   * ro'yxatda hali bor posilkalarniki (kesishma, `keepScannedInList`; eo3eeJxs). Ilgari hammasi jimgina
   * o'chardi va operator yarim qopni qaytadan skanerlardi. Effekt emas — render paytida (React tavsiyasi):
   * ro'yxatdan chiqqan posilka belgisi bir kadr ham turmaydi.
   */
  const [listVersion, setListVersion] = useState(query.dataUpdatedAt);
  if (listVersion !== query.dataUpdatedAt) {
    setListVersion(query.dataUpdatedAt);
    const kept = keepScannedInList(orders, scannedIds, scannedTokens);
    if (kept.ids !== scannedIds) setScannedIds(new Set(kept.ids));
    if (kept.tokens !== scannedTokens) setScannedTokens([...kept.tokens]);
    if (lastBag) {
      const memberIds = lastBag.memberIds.filter((id) => byId.has(id));
      if (memberIds.length !== lastBag.memberIds.length) setLastBag(memberIds.length ? { ...lastBag, memberIds } : null);
    }
  }

  /**
   * F5 DAN KEYIN SKANLAR TIKLANADI (eo3eeJxs, `scanDraft.ts`). Ro'yxat VA foydalanuvchi kelgach bir marta o'qiladi:
   * ro'yxatsiz qaysi posilka hali kutayotgani noma'lum, sessiya esa sahifadan keyin tiklanadi. Tiklanguncha
   * yozilmaydi — aks holda boshlang'ich bo'sh ro'yxat saqlangan qoralamani o'chirib yuborardi.
   */
  const [draftUserId, setDraftUserId] = useState<string | null>(null);
  if (userId && draftUserId !== userId && query.data) {
    setDraftUserId(userId);
    const draft = readScanDraft(userId, String(marketId));
    if (draft) {
      const restored = applyScanDraft(orders, draft);
      setScannedIds(restored.ids);
      setScannedTokens(restored.tokens);
      setBagTokens(restored.bagTokens);
    }
  }
  useEffect(() => {
    if (userId && draftUserId === userId) writeScanDraft(userId, String(marketId), scannedTokens, [...bagTokens]);
  }, [bagTokens, draftUserId, marketId, scannedTokens, userId]);

  /** Ro'yxatdagi (hozirgi) posilkalar — «Qaytarish» kechikib bosilsa, ro'yxatdan chiqqan posilka qaytmasin. */
  const liveIdsRef = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    liveIdsRef.current = new Set(byId.keys());
  }, [byId]);

  /**
   * QOP SKANI: qopdagi hali belgilanmagan posilkalar belgilanadi. Serverga har
   * birining O'Z tokeni ketadi (bittalab skan bilan ayni yo'l) — qop tokeni
   * esa faqat ularni topish uchun. Hisob: "Qop: N posilkadan M tasi".
   */
  const markBatch = (members: IncomingOrder[], size: number | null) => {
    const fresh = members.filter((order) => !scannedIds.has(order.id) && String(order.qr_code_token ?? "").trim());
    const bag = bagProgressOf(members[0], bags);
    // Ilgari qabul qilinganlar ro'yxatda yo'q va kamomad emas: kutilgani — hamkor aytgani minus ular.
    const total = Math.max(bag ? bag.size - bag.received : (size ?? 0), members.length);
    if (!fresh.length) {
      const text = t("incomingBatchAlready", { size: total, count: members.length });
      void playScanFeedback("error", text, undefined, { voice: "duplicate" });
      setMessage({ tone: "warn", text });
      return;
    }
    setScannedIds((prev) => {
      const next = new Set(prev);
      fresh.forEach((order) => next.add(order.id));
      return next;
    });
    setScannedTokens((prev) => [...prev, ...fresh.map((order) => String(order.qr_code_token).trim())]);
    setBagTokens((prev) => new Set([...prev, ...fresh.map((order) => String(order.qr_code_token).trim())]));
    const marked = members.filter((order) => scannedIds.has(order.id)).length + fresh.length;
    const partial = bag !== null && bag.missing > 0;
    const text = partial
      ? t("incoming.partialScan", { bag: bag.label, arrived: bag.arrived, size: bag.size })
      : t("incomingBatchMarked", { size: total, count: marked });
    // Ikkala holda ham posilkalar ro'yxatga QO'SHILDI (serverda qabul «Qabul qilish» tugmasida) — ibora «Qo'shildi».
    // Qop to'liq emas — ohang xato (S5, ogohlantirish), lekin tur bo'yicha «Xatolik bo'ldi» aytilmaydi: operator skan
    // o'tmadi deb qayta skanerlab, «Allaqachon skanerlangan» olardi (DamKku7C).
    void playScanFeedback(partial ? "error" : "success", text, undefined, { voice: "added" });
    setLastBag({ memberIds: members.map((order) => order.id), total });
    setMessage({
      tone: marked < total ? "warn" : "success",
      text,
      detail: partial ? t("incoming.partialScanDetail", { marked, missing: bag.missing }) : undefined,
      // «Olib tashlash» — faqat shu skan belgilaganlar (oldin bittalab skanerlanganlar qoladi).
      undoIds: fresh.map((order) => order.id),
    });
  };

  /**
   * Ro'yxatda na posilka, na qop topilmadi — server qop tokenini biladimi?
   * (`GET /scan/:token` qop qidiruvi.) Faqat moslik bo'lmaganda so'raladi:
   * oddiy skan avvalgidek serverga bormaydi.
   *
   * Backend tokenni aniq solishtiradi va qop tokeni katta harfli bo'lishi ham mumkin (`BTB-…`), shuning uchun
   * avval skanerlangan yozuvi, topilmasa kichik harflisi so'raladi.
   */
  /**
   * Skan tartib raqami (skan auditi #13): kechikkan server javobi keyingi skan natijasini (va ovozini) bosib
   * ketmasin — faqat hali OXIRGI skan bo'lsa qo'llanadi.
   */
  const scanSeqRef = useRef(0);
  /** Ro'yxat bir vaqtda bir marta qayta so'raladi (ketma-ket topilmagan skanlar bitta so'rovni kutadi). */
  const missRefetchRef = useRef<ReturnType<typeof query.refetch> | null>(null);

  /**
   * Ro'yxatda na posilka, na qop topilmadi:
   *   1) ro'yxat bir marta yangilanadi va kod qayta moslanadi (skan auditi #12/#102 — hamkor sahifa ochilgandan
   *      keyin yuborgan posilka «topilmadi» bo'lmasin);
   *   2) so'ng server qop tokenini biladimi (`GET /scan/:token` qop qidiruvi).
   *
   * Backend tokenni aniq solishtiradi va qop tokeni katta harfli bo'lishi ham mumkin (`BTB-…`), shuning uchun
   * avval skanerlangan yozuvi, topilmasa kichik harflisi so'raladi.
   */
  const resolveRemoteBatch = async (token: string, raw: string, seq: number) => {
    missRefetchRef.current ??= query.refetch().finally(() => {
      missRefetchRef.current = null;
    });
    const refreshed = await missRefetchRef.current.catch(() => null);
    const freshItems = refreshed?.data?.items ?? orders;
    const keys = scanKeyCandidates(raw, window.location.origin);
    if (seq !== scanSeqRef.current) return;
    const freshOrder = findByScanKeys(indexByToken(freshItems), keys);
    if (freshOrder) {
      markOrder(freshOrder);
      return;
    }
    const freshBatch = findByScanKeys(indexByBatch(freshItems), keys);
    if (freshBatch?.length) {
      const size = Number(freshBatch[0].external_batch_size);
      markBatch(freshBatch, Number.isFinite(size) && size > 0 ? size : freshBatch.length);
      return;
    }

    const lookup = (value: string) => fetchExternalBatchScan(value).catch(() => null);
    const lowered = token.toLowerCase();
    const batch = (await lookup(token)) ?? (lowered === token ? null : await lookup(lowered));
    if (seq !== scanSeqRef.current) return;
    const members = batch
      ? freshItems.filter((order) =>
          batch.members.some(
            (member) =>
              (member.id && member.id === order.id) ||
              (member.token && member.token === String(order.qr_code_token ?? "").trim()),
          ),
        )
      : [];
    if (!batch || !members.length) {
      void playScanFeedback("missing", t("incoming.cameraNotInList"));
      // Qaysi kod — xabarda (kechikkan javob boshqa skan bilan adashtirilmasin).
      setMessage({ tone: "error", text: t("incomingScanNotFound"), detail: token });
      return;
    }
    markBatch(members, batch.size ?? members.length);
  };

  /** Bitta posilkani belgilash (ro'yxatdan yoki yangilangan ro'yxatdan topilgan). */
  const markOrder = (order: IncomingOrder) => {
    if (scannedIds.has(order.id)) {
      const text = `${orderLabel(order)} — ${t("incomingScanDuplicate")}`;
      void playScanFeedback("error", text, undefined, { voice: "duplicate" });
      setMessage({
        tone: "warn",
        text,
      });
      return;
    }

    void playScanFeedback("success", `${orderLabel(order)} — ${t("incomingScanAdded")}`, undefined, { voice: "added" });
    setScannedIds((prev) => new Set(prev).add(order.id));
    // Skanerlangan yozuv emas, asl token: backend aniq solishtiradi, KATTA harfli yozuv u yerda topilmaydi.
    const token = parcelToken(order);
    setScannedTokens((prev) => (prev.includes(token) ? prev : [...prev, token]));
    setMessage({
      tone: "success",
      text: `${orderLabel(order)} — ${t("incomingScanAdded")}`,
      detail: orderDetail(order),
      undoIds: [order.id],
    });
  };

  const handleScan = (raw: string) => {
    const latin = latinizeKeyboardLayout(raw);
    const token = extractScannerToken(latin) ?? latin.trim();
    if (!token) return;
    const seq = (scanSeqRef.current += 1);

    // Ro'yxat yuklanmagan bo'lsa "ro'yxatda yo'q" deyish yolg'on bo'lardi —
    // posilkani hali hech narsa bilan solishtirib bo'lmaydi.
    if (query.isLoading || listFailed) {
      void playScanFeedback("error", t("incoming.cameraListNotReady"), undefined, { voice: "wait" });
      setMessage({ tone: "error", text: t("incomingScanListNotReady") });
      return;
    }

    const keys = scanKeyCandidates(raw, window.location.origin);
    const order = findByScanKeys(byToken, keys);
    if (!order) {
      const batchMembers = findByScanKeys(byBatch, keys);
      if (batchMembers?.length) {
        const size = Number(batchMembers[0].external_batch_size);
        markBatch(batchMembers, Number.isFinite(size) && size > 0 ? size : batchMembers.length);
        return;
      }
      void resolveRemoteBatch(token, raw, seq);
      return;
    }
    markOrder(order);
  };

  useKeyboardScanner({
    enabled: allowed && listening,
    onScan: (value) => {
      if (value.length < KEYBOARD_SCAN_MIN_LENGTH && !value.includes("/scan/")) return false;
      handleScan(value);
      return true;
    },
  });

  /** Chala qopdan posilka bor — avval tasdiq (ega S2). `true` — qabul davom etadi. */
  const confirmPartialBags = () => {
    const scannedBags = partialBagsInScan(orders, scannedIds, bags);
    if (!scannedBags.length) return Promise.resolve(true);
    const value = (count: number) => formatNumberLocalized(count, { language });
    const bagsCount = value(scannedBags.length);
    const left = orders.length - scannedIds.size;
    return confirm({
      title: t("incoming.partialConfirmTitle", { value: bagsCount }),
      description: t("incoming.partialConfirmContext", { source: cameraSource, value: value(scannedIds.size) }),
      lead: t("incoming.partialConfirmLead", { value: bagsCount }),
      icon: TriangleAlert,
      iconTone: "warning",
      size: "md",
      closable: true,
      confirmLabel: t("incoming.partialConfirmAction"),
      confirmIcon: Check,
      details: (
        <ul className="m-0 flex list-none flex-col p-0">
          {scannedBags.map((bag, index) => (
            <li
              key={bag.token}
              className={cx(
                "flex flex-wrap items-center justify-between gap-x-3 gap-y-1",
                index > 0 && "mt-3 border-t border-border pt-3",
              )}
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-semibold [overflow-wrap:anywhere]">{t("incoming.bagLabel", { bag: bag.label })}</span>
                <span className="text-[13px] text-text-muted">
                  {t("incoming.partialConfirmBag", { size: bag.size, arrived: bag.arrived, scanned: bag.scanned })}
                </span>
              </span>
              <Badge tone="warning" dot>
                {t("incoming.partialConfirmMissing", { value: value(bag.missing) })}
              </Badge>
            </li>
          ))}
        </ul>
      ),
      children: (
        <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[13px] text-text-muted">
          <li className="flex items-start gap-2">
            <Info size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span className="min-w-0">
              {t("incoming.partialConfirmReceive", {
                scanned: value(scannedIds.size),
                missing: value(scannedBags.reduce((sum, bag) => sum + bag.missing, 0)),
              })}
            </span>
          </li>
          {left > 0 ? (
            <li className="flex items-start gap-2">
              <Circle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
              <span className="min-w-0">{t("incoming.partialConfirmLeft", { value: value(left) })}</span>
            </li>
          ) : null}
        </ul>
      ),
    });
  };

  const handleReceive = async () => {
    if (!scannedTokens.length || receiveClosed) return;
    if (!(await confirmPartialBags())) {
      inputRef.current?.focus();
      return;
    }
    // Qop skani belgilagan va hali ro'yxatda turganlar (qopdagi posilka olib tashlangan bo'lsa — sanalmaydi).
    const sentByBag = new Set(scannedTokens.filter((token) => bagTokens.has(token)));
    // Yuborilganlar (skan auditi #14): so'rov davomida skanerlanganlar natijadan keyin o'chib ketmasin.
    const sentTokens = [...scannedTokens];
    const sent = new Set(sentTokens);
    const clearSent = () => {
      setScannedTokens((prev) => prev.filter((token) => !sent.has(token)));
      setScannedIds((prev) => {
        const next = new Set(prev);
        for (const order of orders) if (sent.has(parcelToken(order))) next.delete(order.id);
        return next;
      });
      setBagTokens((prev) => new Set([...prev].filter((token) => !sent.has(token))));
      setLastBag(null);
    };

    receiveByScan.mutate(sentTokens, {
      onSuccess: (result) => {
        /**
         * ⚠️ QABUL QILINMAGANLARNI KO'RSATISH SHART. Server tokenni
         * moslay olmasa sababini qaytaradi ("tashqi posilka emas",
         * "allaqachon received", "tizimda topilmadi"). Ularni yashirsak
         * operator "hammasi qabul qilindi" deb o'ylab, qolib ketgan
         * posilkani sezmaydi.
         */
        if (result.unmatched.length) {
          const detail = result.unmatched
            .map((u) => `${u.token.slice(0, 10)}… — ${u.reason}`)
            .join("; ");
          setMessage({
            tone: result.received > 0 ? "warn" : "error",
            text: t("incoming.receivePartial", {
              received: result.received,
              failed: result.unmatched.length,
              detail,
            }),
          });
        } else {
          const byBag = countReceivedByBag(sentByBag, result);
          const already = result.alreadyReceived?.length ?? 0;
          setMessage({
            tone: "success",
            text:
              byBag > 0
                ? t("incomingReceivedByBag", { count: byBag, received: result.received })
                : `${result.received} ${t("incomingReceiveSuccess")}`,
            // Skan auditi #22/#89: allaqachon qabul qilinganlar — xato emas (timeout'dan keyingi qayta bosish).
            detail: already > 0 ? t("incoming.alreadyReceivedNote", { value: already }) : undefined,
          });
        }
        clearSent();
        void query.refetch();
        inputRef.current?.focus();
      },
      onError: (error) => {
        // Qabul shu orada yopildi (409 `ORDER_RECEIVE_CLOSED`) — holat qayta o'qiladi, ogohlantirish chiqadi.
        if (isOrderReceiveClosedError(error)) void refetchIntake();
        // Skan auditi #22: javob kelmadi / timeout / 5xx — server ishni tugatgan bo'lishi mumkin. Ro'yxat yangilanadi
        // (qabul qilinganlar undan chiqadi, belgilar `keepScannedInList` bilan tushadi), operatorga aytiladi.
        const status = getErrorStatus(error);
        if (!status || status >= 500) {
          void query.refetch();
          setMessage({
            tone: "warn",
            text: t("incoming.receiveUnknown"),
            detail: getBackendErrorMessage(error) ?? undefined,
          });
          return;
        }
        // Backend sababini ATAYLAB ko'rsatamiz — umumiy xabar operatorni
        // ko'r qoldirardi.
        setMessage({
          tone: "error",
          text: getBackendErrorMessage(error) ?? t("incomingReceiveError"),
        });
      },
    });
  };

  /** Belgini olish (server amali yo'q — qabul sahifadagi «Qabul qilish» bilan). Kamera «Bekor qilish» ham shu. */
  const unscanMany = (targets: readonly IncomingOrder[]) => {
    const ids = new Set(targets.map((order) => order.id));
    const tokens = new Set(targets.map(parcelToken));
    setScannedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
    setScannedTokens((prev) => prev.filter((item) => !tokens.has(item)));
  };
  const unscan = (order: IncomingOrder) => unscanMany([order]);

  /** «Qaytarish»: olib tashlangan belgilar qaytadi (ro'yxatda hali bor va qayta belgilanmaganlari). */
  const restoreScans = (targets: readonly IncomingOrder[]) => {
    const live = targets.filter((order) => liveIdsRef.current.has(order.id) && parcelToken(order));
    if (!live.length) return;
    setScannedIds((prev) => {
      const next = new Set(prev);
      live.forEach((order) => next.add(order.id));
      return next;
    });
    setScannedTokens((prev) => {
      const present = new Set(prev);
      return [...prev, ...live.map(parcelToken).filter((token) => !present.has(token))];
    });
    inputRef.current?.focus();
  };

  /**
   * SKANNI OLIB TASHLASH (eo3eeJxs, maket `*-incoming-scan-undo`): qatordagi yoki oxirgi skan xabaridagi
   * «Olib tashlash». Belgi darhol olinadi, 5 soniyalik «Olib tashlandi» xabarida «Qaytarish» (ega S4); fokus
   * skanerga qaytadi — operator keyingi posilkani darhol skanerlaydi.
   */
  const undoScans = (targets: readonly IncomingOrder[]) => {
    const live = targets.filter((order) => scannedIds.has(order.id));
    if (!live.length) return;
    unscanMany(live);
    const left = scannedIds.size - live.length;
    const subject =
      live.length === 1
        ? orderLabel(live[0])
        : t("incoming.parcelsCount", { count: live.length, value: formatNumberLocalized(live.length, { language }) });
    notify.info(t("incoming.unscanDone"), {
      id: UNSCAN_TOAST_ID,
      duration: UNSCAN_TOAST_MS,
      description: `${subject} · ${formatNumberLocalized(left, { language })} / ${formatNumberLocalized(orders.length, { language })}`,
      action: { label: t("incoming.unscanRestore"), onClick: () => restoreScans(live) },
    });
    inputRef.current?.focus();
  };

  // Jadval `memo` — qatordagi tugma uchun barqaror funksiya (har skan xabari jadvalni qayta chizmasin).
  const undoRef = useRef(undoScans);
  useEffect(() => {
    undoRef.current = undoScans;
  });
  const handleRowUnscan = useCallback((order: IncomingOrder) => undoRef.current([order]), []);
  // «Qaytarish» xabari faqat shu sahifa (manba) uchun — boshqa manbaga o'tilsa yoki sahifa yopilsa yo'qoladi
  // (aks holda tugma jimgina hech narsa qilmasdi).
  useEffect(() => () => notify.dismiss(UNSCAN_TOAST_ID), []);

  // Kamera ro'yxati — skanerlash tartibida, yangisi birinchi (token — tartib manbai).
  const cameraList: ScanTargetListItem[] = [...scannedTokens]
    .reverse()
    .map((token) => byToken.get(normalizeScanKey(token)))
    .filter((order): order is IncomingOrder => Boolean(order))
    .map((order) => ({
      key: order.id,
      title: [orderLabel(order), order.customer?.name?.trim()].filter(Boolean).join(" · "),
      subtitle: [districtName(order), typeof order.total_price === "number" ? formatMoneyLocalized(order.total_price, { language }) : null]
        .filter((part) => part && part !== "—")
        .join(" · "),
      tone: "success",
      onUndo: () => unscan(order),
    }));
  const cameraSource = source ? sourceLabel(source) : t("incoming.untitledSource", { id: marketId });
  const cameraArrived = listReady ? total : orders.length;

  useScanTarget(
    allowed
      ? {
          id: `incoming:${marketId}`,
          title: t("incoming.cameraTitle"),
          context: t("incoming.cameraContext", {
            source: cameraSource,
            count: cameraArrived,
            value: formatNumberLocalized(cameraArrived, { language }),
          }),
          note: { title: t("incoming.cameraNoteTitle"), text: t("incoming.cameraNoteText", { source: cameraSource }) },
          progress: { done: scannedIds.size, total: orders.length, label: t("incoming.cameraMeter") },
          stats:
            bagShortage > 0
              ? [{ key: "bag", label: t("incoming.cameraBagShortage"), value: bagShortage, tone: "warning" }]
              : undefined,
          list: cameraList,
          listTitle: t("incoming.cameraListTitle"),
          switcher: {
            label: cameraSource,
            value: String(marketId ?? ""),
            title: t("incoming.cameraSwitcherTitle"),
            options: async () => {
              const result = await sources.refetch();
              if (result.isError && result.data === undefined) throw result.error;
              return (result.data ?? []).map((item) => ({
                value: item.market_id,
                label: sourceLabel(item),
                meta: t("incoming.parcelsCount", {
                  count: item.orders_count,
                  value: formatNumberLocalized(item.orders_count, { language }),
                }),
              }));
            },
            onSelect: (value) => navigate(`/new-orders/incoming/${value}`),
          },
          onScan: (raw) => handleScan(raw),
          finish: { label: t("ui:camera.action.finish"), onFinish: () => undefined },
        }
      : null,
  );

  if (!allowed) {
    return <ErrorState kind="forbidden" framed title={t("incomingNoAccess")} description={null} />;
  }

  const scannedCount = scannedIds.size;
  const scannedPercent = orders.length ? Math.min(100, (scannedCount / orders.length) * 100) : 0;
  const scannerReady = listReady && orders.length > 0;
  const ordersSum = orders.reduce(
    (sum, order) => sum + (typeof order.total_price === "number" ? order.total_price : 0),
    0,
  );
  const unit = t("incoming.unitTa");
  const bagsCount = countBags(orders);
  // Yangilash belgilarni saqlaydi; fokus skanerga qaytadi (tugma bosilgach skaner yozuvi tugmaga tushmasin).
  const refetch = () => {
    void query.refetch();
    inputRef.current?.focus();
  };

  // Oxirgi skan xabaridagi «Olib tashlash» — shu skanning belgilari hali turgan bo'lsa.
  const messageUndoTargets = (message?.undoIds ?? [])
    .map((id) => byId.get(id))
    .filter((order): order is IncomingOrder => Boolean(order && scannedIds.has(order.id)));
  const messageUndo: ScanMessageUndo | null = messageUndoTargets.length
    ? {
        label:
          messageUndoTargets.length === 1
            ? t("incoming.unscanLabel", { order: orderLabel(messageUndoTargets[0]) })
            : t("incoming.unscanManyLabel", {
                count: messageUndoTargets.length,
                value: formatNumberLocalized(messageUndoTargets.length, { language }),
              }),
        onUndo: () => undoScans(messageUndoTargets),
      }
    : null;

  // Manba nomi manbalar ro'yxatidan: yuklanayotganda — skelet (boshqa manba nomi miltillamasin).
  const title = source ? (
    sourceLabel(source)
  ) : sources.isLoading ? (
    <>
      <span className="sr-only">{t("incoming.sourcesTitle")}</span>
      <Skeleton shape="block" width={180} height={28} className="inline-block align-middle" />
    </>
  ) : (
    t("incoming.untitledSource", { id: marketId })
  );

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        back="/new-orders/incoming"
        backLabel={t("incoming.sourcesTitle")}
        title={title}
        description={t("incomingSubtitle")}
        actions={
          <>
            <Button
              variant="secondary"
              leftIcon={RefreshCw}
              loading={query.isFetching && !query.isLoading}
              onClick={refetch}
            >
              {t("refresh")}
            </Button>
            <Button
              leftIcon={Check}
              disabled={scannedCount === 0 || receiveClosed}
              loading={receiveByScan.isPending}
              loadingText={t("incomingReceiving")}
              onClick={() => void handleReceive()}
            >
              {t("incoming.receive", { count: scannedCount })}
              <span className="max-md:hidden">{t("incoming.receiveUnit", { count: scannedCount })}</span>
            </Button>
          </>
        }
      />

      {receiveClosed ? (
        // `.el-alert` (CODE-MAP 2.7) — market yangi buyurtmalaridagi ogohlantirish bilan bir xil tuzilma va matn.
        <div
          role="status"
          data-testid="incoming-receive-closed"
          className={cx("flex items-start gap-3 rounded-xl px-4 py-3 text-sm", TONE_SOFT.warning)}
        >
          <Clock size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1 text-text [overflow-wrap:anywhere]">
            <div className="font-bold">
              {tNewOrders("marketOrders.receiveClosedTitle", { time: intake.receiveCutoffTime ?? "" })}
            </div>
            {intake.receiveReopensAt
              ? tNewOrders("marketOrders.receiveClosedReopens", { time: formatTimeLocalized(intake.receiveReopensAt) })
              : tNewOrders("marketOrders.receiveClosedBody")}
          </div>
        </div>
      ) : null}

      {exemptWhileClosed ? (
        <div
          role="status"
          data-testid="incoming-receive-exempt"
          className={cx("flex items-start gap-3 rounded-xl px-4 py-3 text-sm", TONE_SOFT.info)}
        >
          <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1 text-text [overflow-wrap:anywhere]">
            <div className="font-bold">{t("incoming.exemptTitle", { time: intake.receiveCutoffTime ?? "" })}</div>
            {t("incoming.exemptBody")}
          </div>
        </div>
      ) : null}

      {/* ===== Skaner + raqamlar + oxirgi natija ===== */}
      <Card aria-label={t("incoming.scanCardLabel")} bodyClassName="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2">
            <ScanInput
              inputRef={inputRef}
              onScan={handleScan}
              placeholder={t("incomingScanPlaceholder")}
              label={t("incoming.scanInputLabel")}
            />
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 max-md:hidden">
              {scannerReady && listening ? (
                <Badge tone="success" dot role="status">
                  {t("incoming.scannerReady")}
                </Badge>
              ) : null}
              <span className="text-xs text-text-muted">{t("incoming.scannerHint")}</span>
            </div>
          </div>

          {/* Raqamlar doim ko'rinadi — operator taxmin qilmasligi kerak. */}
          <dl className="m-0 flex items-end gap-8">
            <div className="flex flex-col gap-0.5">
              <dt className={OVERLINE}>{t("incomingArrived")}</dt>
              <dd className={STAT_VALUE}>
                {listReady ? (
                  <>
                    {formatNumberLocalized(total)}
                    {unit ? <span className={STAT_UNIT}>{unit}</span> : null}
                  </>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className={OVERLINE}>{t("incomingScanned")}</dt>
              <dd className={STAT_VALUE}>
                {listReady ? (
                  <>
                    <span className="text-success-fg">{formatNumberLocalized(scannedCount)}</span>
                    <span className={STAT_UNIT}>/ {formatNumberLocalized(orders.length)}</span>
                  </>
                ) : (
                  "—"
                )}
              </dd>
            </div>
          </dl>
        </div>

        {scannerReady ? (
          <div
            role="progressbar"
            aria-label={t("incoming.progressLabel")}
            aria-valuemin={0}
            aria-valuemax={orders.length}
            aria-valuenow={scannedCount}
            className="h-2 overflow-hidden rounded-full bg-sunken"
          >
            <span
              className="block h-full rounded-full bg-success transition-[width] duration-150 motion-reduce:transition-none"
              style={{ width: `${scannedPercent}%` }}
            />
          </div>
        ) : null}

        {message ? <ScanMessage message={message} undo={messageUndo} /> : null}
      </Card>

      {/* ===== Ro'yxat ===== */}
      {listStale ? (
        <div
          role="alert"
          className={cx("flex flex-wrap items-center gap-3 rounded-xl px-4 py-3 text-sm", TONE_SOFT.warning)}
        >
          <TriangleAlert size={20} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 flex-1 font-semibold text-text [overflow-wrap:anywhere]">
            {t("incomingStaleWarning")}
          </span>
          <Button variant="secondary" size="sm" leftIcon={RefreshCw} loading={query.isFetching} onClick={refetch}>
            {t("retry")}
          </Button>
        </div>
      ) : null}

      {listReady && partialBags.length > 0 ? <PartialBagsAlert bags={partialBags} /> : null}

      <Card
        padding="none"
        title={t("incoming.listTitle")}
        actions={
          listReady && orders.length > 0 ? (
            <p className="m-0 text-[13px] text-text-muted">
              <Trans
                t={t}
                i18nKey={bagsCount > 0 ? "incoming.listSummaryBags" : "incoming.listSummary"}
                values={{
                  count: orders.length,
                  value: formatNumberLocalized(orders.length, { language }),
                  bags: formatNumberLocalized(bagsCount, { language }),
                  sum: formatMoneyLocalized(ordersSum),
                }}
                components={{ b: <strong className="font-semibold text-text" /> }}
              />
            </p>
          ) : null
        }
      >
        <QueryBoundary
          query={query}
          isEmpty={(data) => data.items.length === 0}
          // Boshqa manbaga o'tilsa (`:marketId` almashdi) oldingi manbaning ro'yxati ko'rsatilmaydi: jadval
          // sahifaning joriy `orders` idan chiziladi, skan ham faqat joriy ro'yxat bilan solishtiriladi — skelet.
          keepPreviousData={false}
          loading={
            <SkeletonTable
              framed={false}
              rows={6}
              columns={["", t("incoming.colOrder"), t("incoming.colCustomer"), t("incoming.colDistrict"), t("incoming.colAmount")]}
            />
          }
          empty={<EmptyState icon={Inbox} title={t("incomingEmpty")} />}
          error={(error, retry) => (
            <ErrorState
              error={error}
              title={t("incomingLoadError")}
              description={listErrorReason}
              onRetry={retry}
              retrying={query.isFetching}
            />
          )}
        >
          {(_data, { isRefetching }) => (
            <IncomingTable
              orders={orders}
              scannedIds={scannedIds}
              bags={bags}
              onUnscan={handleRowUnscan}
              busy={isRefetching}
            />
          )}
        </QueryBoundary>
      </Card>
    </div>
  );
};

/** Manba almashsa (kamera ichidagi tanlov ham) — skanerlanganlar va xabar yangidan (`key={marketId}`). */
const IncomingOrdersRoute = () => {
  const { marketId } = useParams<{ marketId: string }>();
  return <IncomingOrdersPage key={marketId} />;
};

export default memo(IncomingOrdersRoute);
