// dizayn-v2: (maket yo'q) superadmin-neworders-incoming-scan
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Clock, Globe, ScanLine } from "lucide-react";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { cx } from "../../../shared/lib/cx";
import { formatDateTimeLocalized, formatTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { latinizeKeyboardLayout } from "../../../shared/lib/scanToken";
import { playScanFeedback } from "../../../shared/lib/scanner/feedback";
import { useScanNotFoundMemory } from "../../../shared/lib/scanner/notFoundMemory";
import { useScanTarget, type ScanSource, type ScanTargetListItem } from "../../../shared/lib/scanner/scanTargets";
import { useKeyboardScanner } from "../../../shared/lib/useKeyboardScanner";
import { useScannerListening } from "../../../shared/lib/useScannerListening";
import { integrationKeys, useGetIntegrationById } from "../../../entities/integrations";
import { checkSiteDuplicates, importSiteOrders, searchSiteOrderByQr } from "../../../entities/integrations/siteIntake";
import { normalizeOrderStatus, ORDER_STATUS_NS, ORDER_STATUS_REGISTRY } from "../../../entities/order";
import { incomingOrdersKey, incomingSourcesKey, receiveTokensInChunks } from "../../../entities/incoming-orders";
import { isOrderReceiveClosedError, useOrderIntake } from "../../../entities/order-intake";
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  Spinner,
  TONE_SOFT,
} from "../../../shared/ui/primitives";
import ScanInput from "../../incoming-orders/ui/ScanInput";
import { ScanMessage, type ScanMessageData, type ScanMessageUndo } from "../../incoming-orders/ui/ScanMessage";
import {
  EXISTING_SKIP_REASONS,
  isEmptySiteAnswer,
  knownSkipReason,
  previewsTotal,
  qrSearchEndpoint,
  readSiteMapping,
  toSitePreview,
  unwrapSiteOrders,
  type SiteOrderPreview,
} from "./model/siteOrder";
import { applySiteEdit, siteProblems, type SiteOrderEdit } from "./model/siteEdit";
import { isEditableState, isWaitingState, siteRowState, type SiteRowState } from "./model/siteAccept";
import {
  decideSiteScan,
  findListDuplicate,
  parseSiteDuplicateChecks,
  type SiteDuplicateMatch,
  type SitePhoneMatch,
} from "./model/siteDuplicate";
import { useSiteDistricts } from "./model/useSiteDistricts";
import SiteOrderEditDialog from "./ui/SiteOrderEditDialog";
import SiteOrdersTable from "./ui/SiteOrdersTable";
import { siteOrderLabel } from "./ui/siteOrderLabel";

/** Bundan qisqa qiymat fokussiz yo'lda skan emas, odam bosgan tugma (`incoming-orders` dagi chegara). */
const KEYBOARD_SCAN_MIN_LENGTH = 6;

/** `.el-overline` · `.el-stat-value` · `.el-stat-unit` (CODE-MAP 0.2, 2.4) — «Kiruvchi posilkalar» skani bilan bir xil. */
const OVERLINE = "text-xs font-semibold uppercase tracking-[.05em] text-text-muted";
const STAT_VALUE = "m-0 whitespace-nowrap text-[28px] leading-9 font-bold tracking-[-.01em] text-text";
const STAT_UNIT = "ml-1 text-sm font-semibold tracking-normal text-text-muted";

const httpStatus = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status;

/** Skan xabarining kulrang davomi: «Rustam Jo'rayev, +998 90 …». */
const previewDetail = (row: SiteOrderPreview) => [row.name, row.address].filter(Boolean).join(", ") || undefined;

/** Kamera ro'yxatidagi rang: qabul qilingan — yashil, tuzatish kerak — qizil, tasdiq yoki qabul ochilishini kutadi — sariq. */
const CAMERA_TONE: Record<SiteRowState, ScanTargetListItem["tone"]> = {
  accepted: "success",
  already: "neutral",
  sending: "neutral",
  ready: "neutral",
  failed: "danger",
  problem: "danger",
  possible: "warning",
  closed: "warning",
};

/** Saytdan QR qidiruvi — bir vaqtda ko'pi bilan shuncha so'rov (skan auditi #23). */
const SITE_SEARCH_CONCURRENCY = 2;

/**
 * «TASHQI SAYTLAR» → SAYT SKANI (BeePost «Tashqi buyurtmalar» naqshi).
 *
 * Oqim — SKANERLASH = QABUL (ega 2026-12-18, `model/siteAccept.ts`):
 *  1. Operator posilkadagi saytning QR'ini skanerlaydi (USB skaner, maydon yoki kamera).
 *  2. Elchi saytdan shu QR bo'yicha buyurtmani so'raydi (`search-by-qr`), bazadagi dublikatni tekshiradi va qatorni
 *     ro'yxatga qo'shadi.
 *  3. Muammosiz qator O'ZI qabulga ketadi — «Qabul qilish» tugmasi yo'q: buyurtma ulanishning marketi nomidan
 *     yaratiladi (`orders/external/receive`) va o'sha zahoti QR bo'yicha qabul qilinadi
 *     (`orders/external/receive-by-scan` — skan qabulining yagona yo'li, kun tartibi va filial chegarasi bilan).
 *     Qabul qilingan qator ro'yxatda «Qabul qilindi» bo'lib qoladi; o'tmagani — sababi bilan.
 *
 * XATO MA'LUMOT SHU YERDA TUZATILADI (ega 2026-11-25): telefon xato / yo'q, tuman aniqlanmagan yoki summa o'qilmagan
 * bo'lsa qator skanerlanishi bilan qizil bo'ladi va «Tuzatish» oynasi ochiladi (`SiteOrderEditDialog`). Tuzatilmagan
 * qator serverga yuborilmaydi, saqlangach o'zi qabulga ketadi. «Ehtimoliy dublikat» operator tasdig'ini kutadi.
 *
 * SKANLAR NAVBATDA: har skan saytga so'rov, USB skaner esa tez — so'rovlar ketma-ket yuboriladi, takror QR
 * navbatdaligida ham ushlanadi (aks holda bitta posilka ikki qator bo'lardi). Qabul ham navbatda: bitta yuborish
 * ketayotganda tayyor bo'lgan qatorlar keyingi bo'lakda birga ketadi (har posilkaga alohida so'rov emas).
 *
 * Maket yo'q — eng yaqini eski `*-integrations-legacy-source-detail` (2026-12-03 da olib tashlandi; sarlavha «← orqaga · nom · Ulangan»,
 * «Skanerlash» kartasi, «Skanerlangan buyurtmalar» jadvali) va `superadmin-neworders-incoming-scan` (skaner maydoni,
 * raqamlar, oxirgi skan xabari).
 */
const SiteScanPage = () => {
  const { t, i18n } = useTranslation(["newOrders", ORDER_STATUS_NS]);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const { integrationId } = useParams<{ integrationId: string }>();
  const client = useQueryClient();

  const query = useGetIntegrationById(integrationId, { silentError: true });
  const integration = query.data?.data ?? null;
  const marketName = (integration?.market?.name ?? "").trim() || null;
  const mapping = useMemo(() => readSiteMapping(integration?.field_mapping), [integration]);
  const endpoint = integration ? qrSearchEndpoint(integration) : undefined;

  const intake = useOrderIntake();
  const receiveClosed = intake.receiveClosed;
  const refetchIntake = intake.query.refetch;

  const inputRef = useRef<HTMLInputElement>(null);
  const listening = useScannerListening(inputRef);

  /** Ro'yxat — yangisi tepada. `rowsRef` — navbat va qabul har doim eng so'nggi ro'yxatni ko'rsin. */
  const [rows, setRows] = useState<SiteOrderPreview[]>([]);
  const rowsRef = useRef<SiteOrderPreview[]>([]);
  const updateRows = useCallback((next: (prev: SiteOrderPreview[]) => SiteOrderPreview[]) => {
    rowsRef.current = next(rowsRef.current);
    setRows(rowsRef.current);
  }, []);

  const districtsQuery = useSiteDistricts();
  // Bo'sh ro'yxat ham «kelmagan» — tanlash maydoni bo'sh ochilib, saqlashni to'smasin.
  const districts = districtsQuery.data?.length ? districtsQuery.data : null;
  const districtsRef = useRef(districts);
  useEffect(() => {
    districtsRef.current = districts;
  }, [districts]);

  /** Tuzatilayotgan qator (oyna ochiq). */
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const editing = rows.find((row) => row.key === editingKey) ?? null;

  const [message, setMessage] = useState<ScanMessageData | null>(null);
  /**
   * Ogohlantirishlar hisobi (skan rad etildi, tuzatish kerak, dublikat …). Qabul natijasi kech keladi: shu orada
   * keyingi skan ogohlantirish chiqargan bo'lsa, «qabul qilindi» uni bosib ketmaydi (ovozi baribir chalinadi).
   */
  const alertSeqRef = useRef(0);
  const show = useCallback((next: ScanMessageData) => {
    if (next.tone !== "success") alertSeqRef.current += 1;
    setMessage(next);
  }, []);

  /** Kun tartibi bo'yicha qabul yopiq — qatorlar kutadi (`siteAccept.ts` → `closed`), ochilgach o'zi ketadi. */
  const receiveClosedRef = useRef(receiveClosed);
  /** Qabul navbati ishlayapti (bir vaqtda bitta yuborish). */
  const sendingRef = useRef(false);

  /** Saytga ketishi kerak bo'lgan QR'lar (navbat) va hozir so'ralayotgani — takror skanni ushlash uchun. */
  const queueRef = useRef<string[]>([]);
  const inFlightRef = useRef(new Set<string>());
  const [searching, setSearching] = useState(0);

  /** Navbatdagi so'rovlar eng so'nggi ulanish sozlamasi bilan (sahifa ochilgach ulanish qayta o'qilsa ham). */
  const contextRef = useRef({ id: "", slug: "", endpoint: endpoint as string | undefined, mapping });
  useEffect(() => {
    contextRef.current = { id: integration?.id ?? "", slug: integration?.slug ?? "", endpoint, mapping };
  }, [endpoint, integration?.id, integration?.slug, mapping]);

  useEffect(() => {
    if (integration) inputRef.current?.focus();
  }, [integration]);

  const statusLabel = (status: string) => {
    const key = normalizeOrderStatus(status);
    return key ? t(ORDER_STATUS_REGISTRY[key].labelKey, { ns: ORDER_STATUS_NS }) : status;
  };
  const when = (value: string | null) => (value ? formatDateTimeLocalized(value, { language }) : null);

  /** Bazadagi buyurtma: «EL-123 · Qabul qilingan · Bugun, 14:05 · Dilshod». */
  const matchDetail = (match: SiteDuplicateMatch | null, extra?: string) =>
    match
      ? [match.orderNumber, statusLabel(match.status), when(match.receivedAt ?? match.createdAt), match.receivedBy, extra]
          .filter(Boolean)
          .join(" · ")
      : extra;

  /** Ehtimoliy dublikat: «Shu mijozda EL-55 bor: Krem 50 ml ×2 · Yo'lda · Kecha, 18:04». */
  const possibleDetail = (match: SitePhoneMatch) =>
    t("sites.dup.possibleDetail", {
      order: match.orderNumber,
      items: match.items.map((item) => `${item.name} ×${item.quantity}`).join(", ") || "—",
      status: [statusLabel(match.status), when(match.createdAt)].filter(Boolean).join(" · "),
    });

  /**
   * Sayt hozirgina «yo'q» degan QR'lar (404 yoki bo'sh javob): qayta skan saytga bormaydi — o'sha «topilmadi» darhol.
   * Qo'lda yuborilgan QR har doim so'raladi.
   */
  const scanNotFound = useScanNotFoundMemory();
  const showNotFound = (qr: string, error?: unknown) => {
    const text = t("sites.notFound");
    void playScanFeedback("missing", text, undefined, { voice: "notFound" });
    show({ tone: "error", text, detail: getBackendErrorMessage(error) ?? qr });
  };

  const searchOne = async (qr: string) => {
    const { id: integrationId, slug, endpoint: searchEndpoint, mapping: siteMapping } = contextRef.current;
    try {
      const payload = await searchSiteOrderByQr({ slug, qr, endpoint: searchEndpoint });
      const previews = unwrapSiteOrders(payload, siteMapping).map((raw) => toSitePreview(raw, siteMapping, qr));
      if (!previews.length) {
        if (isEmptySiteAnswer(payload)) scanNotFound.remember(qr);
        showNotFound(qr);
        return;
      }
      const inList = (preview: SiteOrderPreview, list: readonly SiteOrderPreview[]) =>
        list.some(
          (row) => row.key === preview.key || (preview.externalId !== null && row.externalId === preview.externalId),
        );
      const candidates = previews.filter(
        (preview, index) =>
          previews.findIndex((other) => other.key === preview.key) === index && !inList(preview, rowsRef.current),
      );
      const showListDuplicate = () => {
        const text = t("sites.duplicate", { order: siteOrderLabel(previews[0]) });
        void playScanFeedback("error", text, undefined, { voice: "duplicate" });
        show({ tone: "warn", text });
      };
      if (!candidates.length) {
        showListDuplicate();
        return;
      }

      /**
       * BAZADA BORMI (2026-12-17, ega Q1–Q3 — `model/siteDuplicate.ts`): qabul qilingan, bekor qilingan yoki boshqa
       * buyurtmaga band QR ro'yxatga qo'shilmaydi. Tekshiruv ishlamasa (`null`) — avvalgidek qo'shiladi.
       */
      const raw = await checkSiteDuplicates(
        integrationId,
        candidates.map((row) => ({
          key: row.key,
          qr_code: row.qr,
          external_id: row.externalId,
          phone: row.phone,
          product_names: row.items.map((item) => item.name),
        })),
      );
      const checks = raw === null ? null : parseSiteDuplicateChecks(raw);
      // Tekshiruv paytida ro'yxat o'zgargan bo'lishi mumkin — qaytadan solishtiriladi.
      const known = rowsRef.current;
      const fresh: SiteOrderPreview[] = [];
      const possible = new Map<string, string>();
      let blocked: { row: SiteOrderPreview; reason: "received" | "cancelled" | "qr_taken"; match: SiteDuplicateMatch | null } | null =
        null;
      for (const preview of candidates) {
        if (inList(preview, known)) continue;
        const decision = decideSiteScan(checks?.get(preview.key));
        if (decision.kind === "block") {
          blocked ??= { row: preview, reason: decision.reason, match: decision.match };
          continue;
        }
        const twin = decision.possible ? null : findListDuplicate(preview, [...fresh, ...known]);
        const row: SiteOrderPreview = { ...preview };
        if (decision.pending) row.pendingOrder = decision.pending.orderNumber;
        if (decision.possible) {
          row.possibleDuplicate = decision.possible.orderNumber;
          possible.set(row.key, possibleDetail(decision.possible));
        } else if (twin) {
          row.possibleDuplicate = siteOrderLabel(twin);
          possible.set(row.key, t("sites.dup.possibleListDetail", { order: siteOrderLabel(twin) }));
        }
        fresh.push(row);
      }
      if (!fresh.length) {
        if (!blocked) {
          showListDuplicate();
          return;
        }
        const order = siteOrderLabel(blocked.row);
        if (blocked.reason === "received") {
          const text = t("sites.dup.received", { order });
          void playScanFeedback("error", text, undefined, { voice: "duplicate" });
          show({ tone: "warn", text, detail: matchDetail(blocked.match) });
        } else if (blocked.reason === "cancelled") {
          const text = t("sites.dup.cancelled", { order });
          void playScanFeedback("error", text, undefined, { voice: "error" });
          show({ tone: "warn", text, detail: matchDetail(blocked.match, t("sites.dup.cancelledHint")) });
        } else {
          const text = t("sites.dup.qrTaken", { order });
          void playScanFeedback("error", text, undefined, { voice: "error" });
          show({ tone: "error", text, detail: matchDetail(blocked.match) });
        }
        return;
      }
      updateRows((prev) => [...fresh, ...prev]);
      // Muammosiz qatorlar shu zahoti qabulga ketadi; xabar va ovoz — qabul natijasida (`announce`).
      void drain();
      const twin = fresh.find((row) => row.possibleDuplicate);
      if (twin) {
        const text = t("sites.dup.possible", { order: siteOrderLabel(twin) });
        void playScanFeedback("error", text, undefined, { voice: "duplicate" });
        show({ tone: "warn", text, detail: possible.get(twin.key), undoIds: [twin.key] });
        return;
      }
      const broken = fresh.filter((row) => siteProblems(row, districtsRef.current).length);
      if (broken.length) {
        const [problem] = siteProblems(broken[0], districtsRef.current);
        const text = t("sites.addedProblem", { order: siteOrderLabel(broken[0]) });
        void playScanFeedback("error", text, undefined, { voice: "error" });
        show({ tone: "warn", text, detail: t(`sites.reason.${problem}`), undoIds: broken.map((row) => row.key) });
        return;
      }
      if (receiveClosedRef.current) {
        const text = t("sites.addedClosed", { order: siteOrderLabel(fresh[0]) });
        void playScanFeedback("error", text, undefined, { voice: "wait" });
        show({ tone: "warn", text, detail: t("sites.addedClosedDetail"), undoIds: fresh.map((row) => row.key) });
        return;
      }
      show({
        tone: "success",
        text:
          fresh.length > 1
            ? t("sites.receivingMany", { value: formatNumberLocalized(fresh.length, { language }) })
            : t("sites.receiving", { order: siteOrderLabel(fresh[0]) }),
        detail:
          fresh.length > 1
            ? undefined
            : fresh[0].pendingOrder
              ? t("sites.dup.pendingDetail", { order: fresh[0].pendingOrder })
              : previewDetail(fresh[0]),
      });
    } catch (error) {
      if (httpStatus(error) === 404) {
        scanNotFound.remember(qr, error);
        showNotFound(qr, error);
        return;
      }
      const text = t("sites.searchError");
      void playScanFeedback("error", text, undefined, { voice: "error" });
      show({ tone: "error", text, detail: getBackendErrorMessage(error) ?? qr });
    }
  };

  /**
   * Navbat — bir vaqtda `SITE_SEARCH_CONCURRENCY` ta so'rov (skan auditi #23). Ilgari qat'iy birma-bir edi: sekin
   * saytda har natija bir necha posilka orqada kelar, operator qayta skanerlab «allaqachon ro'yxatda» olardi.
   */
  const pump = () => {
    while (inFlightRef.current.size < SITE_SEARCH_CONCURRENCY && queueRef.current.length) {
      const qr = queueRef.current.shift() as string;
      inFlightRef.current.add(qr);
      setSearching(queueRef.current.length + inFlightRef.current.size);
      void searchOne(qr).finally(() => {
        inFlightRef.current.delete(qr);
        setSearching(queueRef.current.length + inFlightRef.current.size);
        pump();
      });
    }
  };

  const handleScan = (raw: string, source: ScanSource) => {
    const qr = latinizeKeyboardLayout(raw).trim();
    if (!qr) return;
    if (!integration) {
      const text = t("sites.notReady");
      void playScanFeedback("error", text, undefined, { voice: "wait" });
      show({ tone: "error", text });
      return;
    }
    const queued = queueRef.current.includes(qr) || inFlightRef.current.has(qr);
    if (queued) {
      // Hali saytdan javob kelmagan — «allaqachon ro'yxatda» emas (u yolg'on bo'lardi), «qidirilmoqda».
      const text = t("sites.inProgress", { qr });
      void playScanFeedback("duplicate", text, undefined, { silent: true, step: true });
      show({ tone: "warn", text });
      return;
    }
    const existing = rowsRef.current.find((row) => row.key === qr);
    if (existing) {
      // Shu sessiyada qabul qilingan posilka — «allaqachon qabul qilingan» (Q1 bilan bir xil matn).
      const text =
        existing.stage === "accepted"
          ? t("sites.dup.received", { order: siteOrderLabel(existing) })
          : t("sites.duplicate", { order: siteOrderLabel(existing) });
      void playScanFeedback("error", text, undefined, { voice: "duplicate" });
      show({ tone: "warn", text });
      return;
    }
    const miss = source === "manual" ? null : scanNotFound.recall(qr);
    if (miss) {
      showNotFound(qr, miss.error);
      return;
    }
    scanNotFound.forget(qr);
    queueRef.current.push(qr);
    pump();
  };

  useKeyboardScanner({
    enabled: Boolean(integration) && listening,
    onScan: (value) => {
      if (value.length < KEYBOARD_SCAN_MIN_LENGTH) return false;
      handleScan(value, "keyboard");
      return true;
    },
  });

  const removeRows = useCallback(
    (keys: readonly string[]) => {
      const drop = new Set(keys);
      // Qabulga ketgan yoki qabul qilingan qator — endi buyurtma, ro'yxatdan «olib tashlab» bo'lmaydi.
      updateRows((prev) => prev.filter((row) => !drop.has(row.key) || row.stage !== undefined));
      inputRef.current?.focus();
    },
    [updateRows],
  );
  const handleRemove = useCallback((row: SiteOrderPreview) => removeRows([row.key]), [removeRows]);

  /** Backend `skipped[].reason` → operatorga tushunarli matn. */
  const reasonText = (reason: string) => {
    const known = knownSkipReason(reason);
    return known ? t(`sites.reason.${known}`) : t("sites.reason.other", { reason });
  };

  /** Qatorning ko'rsatiladigan muammosi: server sababi, bo'lmasa oldindan tekshiruv. */
  const errorOf = useCallback(
    (row: SiteOrderPreview): string | null => {
      if (row.error) return row.error;
      const [problem] = siteProblems(row, districts);
      return problem ? t(`sites.reason.${problem}`) : null;
    },
    [districts, t],
  );

  const handleEdit = useCallback((row: SiteOrderPreview) => setEditingKey(row.key), []);
  const closeEdit = useCallback(() => {
    setEditingKey(null);
    inputRef.current?.focus();
  }, []);
  const saveEdit = (edit: SiteOrderEdit) => {
    const row = editing;
    if (!row) return;
    updateRows((prev) => prev.map((item) => (item.key === row.key ? applySiteEdit(item, mapping, edit) : item)));
    show({ tone: "success", text: t("sites.edit.saved", { order: edit.name || siteOrderLabel(row) }) });
    closeEdit();
    // Tuzatilgan qator endi muammosiz bo'lsa — o'zi qabulga ketadi.
    void drain();
  };

  /**
   * Bir bo'lak qatorni qabul qiladi: avval yaratish (`orders/external/receive`), so'ng QR bo'yicha qabul
   * (`receive-by-scan`). Qabul qilingani ro'yxatda «Qabul qilindi» bo'lib qoladi, o'tmagani — sababi bilan; kun
   * tartibi bo'yicha yopilgan bo'lsa — qatorlar kutishga qaytadi (qabul ochilgach o'zi ketadi).
   */
  const sendRows = async (batch: readonly SiteOrderPreview[]) => {
    const errors = new Map<string, string>();
    let closed = false;
    /** Avval qabul qilingan (boshqa xodim yoki oldingi urinish) — xato emas, lekin jim ham emas (2026-12-17). */
    let alreadyTokens = new Set<string>();
    const onFailure = (error: unknown, rows: readonly SiteOrderPreview[]) => {
      if (isOrderReceiveClosedError(error)) {
        closed = true;
        receiveClosedRef.current = true;
        void refetchIntake();
        return;
      }
      const reason = getBackendErrorMessage(error) ?? t("sites.acceptError");
      rows.forEach((row) => errors.set(row.key, reason));
    };

    try {
      // 1) Yaratish. Birinchi bo'lak yiqilsa — hech narsa yaratilmagan.
      const imported = await importSiteOrders(
        contextRef.current.id,
        batch.map((row) => ({ key: row.key, payload: row.payload })),
      );
      imported.skipped.forEach((skip) => {
        // `already_exists` — bor buyurtma, qabul baribir so'raladi; sayt ID'siz qatorni topib bo'lmaydi.
        if (EXISTING_SKIP_REASONS.includes(skip.reason) || skip.external_id === null) return;
        const row = batch.find((item) => item.externalId === String(skip.external_id));
        if (row) errors.set(row.key, reasonText(skip.reason));
      });
      imported.failed.forEach((fail) => {
        errors.set(fail.key, getBackendErrorMessage(fail.reason) ?? t("sites.sendFailed"));
      });

      // 2) Qabul — yaratilgan (yoki avval yaratilib, qabul qilinmay qolgan) buyurtmalar QR bo'yicha.
      const toReceive = batch.filter((row) => !errors.has(row.key));
      if (toReceive.length) {
        try {
          const result = await receiveTokensInChunks(toReceive.map((row) => row.qr));
          alreadyTokens = new Set((result.alreadyReceived ?? []).map((item) => item.token));
          result.unmatched.forEach((miss) => {
            const row = toReceive.find((item) => item.qr === miss.token);
            if (row) errors.set(row.key, miss.reason);
          });
        } catch (error) {
          // Buyurtmalar yaratildi, qabul esa o'tmadi: keyingi urinishda yaratish «already_exists» bilan o'tadi va
          // qabul qaytadan so'raladi.
          onFailure(error, toReceive);
        }
      }
    } catch (error) {
      onFailure(error, batch);
    }

    client.invalidateQueries({ queryKey: ["orders"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
    client.invalidateQueries({ queryKey: [incomingOrdersKey] });
    client.invalidateQueries({ queryKey: [incomingSourcesKey] });
    client.invalidateQueries({ queryKey: integrationKeys.all });

    const sent = new Set(batch.map((row) => row.key));
    updateRows((prev) =>
      prev.map((row): SiteOrderPreview => {
        if (!sent.has(row.key)) return row;
        const error = errors.get(row.key);
        if (error) return { ...row, stage: undefined, error };
        if (closed) return { ...row, stage: undefined };
        return { ...row, stage: "accepted", alreadyReceived: alreadyTokens.has(row.qr) || undefined, error: undefined };
      }),
    );
    const already = batch.filter((row) => !errors.has(row.key) && alreadyTokens.has(row.qr)).length;
    /** Shu skan qabul qilganlari (qatorlar bo'yicha — server soni qop a'zolarini ham sanashi mumkin). */
    const received = closed ? 0 : batch.length - errors.size - already;
    return { received, already, failed: errors.size, closed };
  };

  /** Qabul natijasi — ovoz va xabar (bitta posilka — uning nomi bilan, bir nechtasi — soni bilan). */
  const announce = (batch: readonly SiteOrderPreview[], outcome: Awaited<ReturnType<typeof sendRows>>, alertAt: number) => {
    if (outcome.closed && !outcome.failed) {
      const text = t("sites.closedHold");
      void playScanFeedback("error", text, undefined, { voice: "wait" });
      show({ tone: "warn", text, detail: t("sites.addedClosedDetail") });
      return;
    }
    const received = formatNumberLocalized(outcome.received, { language });
    const already = outcome.already
      ? t("sites.acceptAlready", { value: formatNumberLocalized(outcome.already, { language }) })
      : undefined;
    if (outcome.failed) {
      const text = t("sites.acceptPartial", { received, failed: formatNumberLocalized(outcome.failed, { language }) });
      void playScanFeedback("error", text, undefined, { voice: "error" });
      show({
        tone: outcome.received > 0 ? "warn" : "error",
        text,
        detail: [already, t("sites.acceptPartialDetail")].filter(Boolean).join(". "),
      });
      return;
    }
    if (outcome.received <= 0) {
      // Hammasi avval qabul qilingan — «0 ta qabul qilindi» emas, sababi bilan.
      const text = t("sites.acceptNothingNew", { value: formatNumberLocalized(outcome.already, { language }) });
      void playScanFeedback("error", text, undefined, { voice: "duplicate" });
      show({ tone: "warn", text });
      return;
    }
    const single = batch.length === 1 ? batch[0] : null;
    const text = single ? t("sites.received", { order: siteOrderLabel(single) }) : t("sites.acceptDone", { value: received });
    void playScanFeedback("success", text, undefined, { voice: "received" });
    // Shu orada keyingi skan ogohlantirish chiqargan bo'lsa — u ekranda qoladi.
    if (alertSeqRef.current !== alertAt) return;
    setMessage({ tone: "success", text, detail: already ?? (single ? previewDetail(single) : undefined) });
  };

  /**
   * QABUL NAVBATI: tayyor (`siteAccept.ts` → `ready`) qatorlarning hammasi bitta bo'lak bo'lib ketadi; shu orada
   * skanerlanganlari keyingi bo'lakda. Bir vaqtda bitta yuborish — `sendingRef`.
   */
  const drain = async () => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    try {
      for (;;) {
        const batch = rowsRef.current.filter(
          (row) => siteRowState(row, districtsRef.current, receiveClosedRef.current) === "ready",
        );
        if (!batch.length || !contextRef.current.id) break;
        const keys = new Set(batch.map((row) => row.key));
        updateRows((prev) => prev.map((row) => (keys.has(row.key) ? { ...row, stage: "sending" } : row)));
        const alertAt = alertSeqRef.current;
        const outcome = await sendRows(batch);
        announce(batch, outcome, alertAt);
      }
    } finally {
      sendingRef.current = false;
    }
  };
  // Jadval tugmalari (memo) har renderda yangi `drain` ni olsin.
  const drainRef = useRef(drain);
  useEffect(() => {
    drainRef.current = drain;
  });

  // Kun tartibi bo'yicha qabul ochildi — kutib turgan qatorlar o'zi ketadi.
  useEffect(() => {
    receiveClosedRef.current = receiveClosed;
    if (!receiveClosed) void drainRef.current();
  }, [receiveClosed]);

  /** Server rad etgan qatorni qayta yuborish (masalan internet uzilgan edi). */
  const handleRetry = useCallback(
    (row: SiteOrderPreview) => {
      updateRows((prev) => prev.map((item) => (item.key === row.key ? { ...item, error: undefined } : item)));
      inputRef.current?.focus();
      void drainRef.current();
    },
    [updateRows],
  );

  /** «Ehtimoliy dublikat» — operator tekshirdi, bu alohida posilka: qabul qilinadi (Q2). */
  const handleConfirm = useCallback(
    (row: SiteOrderPreview) => {
      updateRows((prev) => prev.map((item) => (item.key === row.key ? { ...item, confirmed: true } : item)));
      inputRef.current?.focus();
      void drainRef.current();
    },
    [updateRows],
  );

  const stateOf = useCallback(
    (row: SiteOrderPreview): SiteRowState => siteRowState(row, districts, receiveClosed),
    [districts, receiveClosed],
  );
  const acceptedRows = rows.filter((row) => stateOf(row) === "accepted");
  const waitingCount = rows.filter((row) => isWaitingState(stateOf(row))).length;

  const unit = t("sites.unitTa");
  const total = previewsTotal(acceptedRows);
  const siteName = integration?.name ?? "";

  // Kamera (markaziy «Skaner» tugmasi) — skan aynan `handleScan` ga tushadi, ro'yxat ham shu.
  const cameraList: ScanTargetListItem[] = rows.map((row) => {
    const state = stateOf(row);
    return {
      key: row.key,
      title: siteOrderLabel(row),
      subtitle: [row.qr, row.amount === null ? null : formatMoneyLocalized(row.amount, { language })]
        .filter(Boolean)
        .join(" · "),
      tone: CAMERA_TONE[state],
      onUndo: isEditableState(state) ? () => handleRemove(row) : undefined,
    };
  });

  useScanTarget(
    integration
      ? {
          id: `site:${integration.id}`,
          title: t("sites.cameraTitle"),
          context: t("sites.cameraContext", { site: siteName, market: marketName ?? "—" }),
          progress: { done: acceptedRows.length, label: t("sites.statAccepted") },
          list: cameraList,
          listTitle: t("sites.listTitle"),
          onScan: (raw, source) => handleScan(raw, source),
          finish: { label: t("ui:camera.action.finish"), onFinish: () => undefined },
        }
      : null,
  );

  // «Olib tashlash» — faqat hali qabulga ketmagan qatorlar (qabul qilingani endi buyurtma).
  const messageUndoKeys = (message?.undoIds ?? []).filter((key) =>
    rows.some((row) => row.key === key && isEditableState(stateOf(row))),
  );
  const messageUndo: ScanMessageUndo | null = messageUndoKeys.length
    ? {
        label: t("sites.removeLast", { value: formatNumberLocalized(messageUndoKeys.length, { language }) }),
        onUndo: () => removeRows(messageUndoKeys),
      }
    : null;

  if (query.isError && !integration) {
    const notFound = httpStatus(query.error) === 404;
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        <PageHeader back="/new-orders/sites" backLabel={t("sites.backLabel")} title={t("shell.sitesTab")} />
        <ErrorState
          framed
          kind={notFound ? "generic" : undefined}
          error={query.error}
          title={notFound ? t("sites.siteNotFound") : t("sites.siteLoadError")}
          onRetry={notFound ? undefined : () => void query.refetch()}
          retrying={query.isFetching}
        />
      </div>
    );
  }

  const title = integration ? (
    siteName
  ) : (
    <>
      <span className="sr-only">{t("shell.sitesTab")}</span>
      <Skeleton shape="block" width={180} height={28} className="inline-block align-middle" />
    </>
  );

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        back="/new-orders/sites"
        backLabel={t("sites.backLabel")}
        title={title}
        meta={
          integration ? (
            <Badge tone={integration.is_active ? "success" : "neutral"} dot>
              {integration.is_active ? t("sites.connected") : t("sites.inactive")}
            </Badge>
          ) : null
        }
        description={integration ? t("sites.scanDescription", { market: marketName ?? "—" }) : undefined}
      />

      {receiveClosed ? (
        // `.el-alert` — «Kiruvchi posilkalar» va market yangi buyurtmalaridagi ogohlantirish bilan bir xil.
        <div
          role="status"
          data-testid="sites-receive-closed"
          className={cx("flex items-start gap-3 rounded-xl px-4 py-3 text-sm", TONE_SOFT.warning)}
        >
          <Clock size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1 text-text [overflow-wrap:anywhere]">
            <div className="font-bold">
              {t("marketOrders.receiveClosedTitle", { time: intake.receiveCutoffTime ?? "" })}
            </div>
            {intake.receiveReopensAt
              ? t("marketOrders.receiveClosedReopens", { time: formatTimeLocalized(intake.receiveReopensAt) })
              : t("marketOrders.receiveClosedBody")}
          </div>
        </div>
      ) : null}

      {/* ===== Skaner + raqamlar + oxirgi natija ===== */}
      <Card aria-label={t("sites.scanCardLabel")} bodyClassName="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2">
            <ScanInput
              inputRef={inputRef}
              onScan={handleScan}
              placeholder={t("sites.scanPlaceholder")}
              label={t("sites.scanInputLabel")}
            />
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              {searching > 0 ? (
                <Badge tone="info" role="status">
                  <Spinner size="sm" className="mr-1.5" />
                  {t("sites.searching", { value: formatNumberLocalized(searching, { language }) })}
                </Badge>
              ) : integration && listening ? (
                <Badge tone="success" dot role="status" className="max-md:hidden">
                  {t("sites.scannerReady")}
                </Badge>
              ) : null}
              <span className="text-xs text-text-muted max-md:hidden">{t("sites.scannerHint")}</span>
            </div>
          </div>

          <dl className="m-0 flex flex-wrap items-end gap-x-8 gap-y-3 max-md:gap-x-6">
            <div className="flex flex-col gap-0.5">
              <dt className={OVERLINE}>{t("sites.statAccepted")}</dt>
              <dd className={STAT_VALUE} data-testid="sites-stat-accepted">
                <span className="text-success-fg">{formatNumberLocalized(acceptedRows.length, { language })}</span>
                {unit ? <span className={STAT_UNIT}>{unit}</span> : null}
              </dd>
            </div>
            {waitingCount ? (
              // Operator amalini kutayotganlar (tuzatish, dublikat tasdig'i, qabul yopiq) — esdan chiqmasin.
              <div className="flex flex-col gap-0.5">
                <dt className={OVERLINE}>{t("sites.statWaiting")}</dt>
                <dd className={STAT_VALUE} data-testid="sites-stat-waiting">
                  <span className="text-danger-fg">{formatNumberLocalized(waitingCount, { language })}</span>
                  {unit ? <span className={STAT_UNIT}>{unit}</span> : null}
                </dd>
              </div>
            ) : null}
            <div className="flex flex-col gap-0.5">
              <dt className={OVERLINE}>{t("sites.statSum")}</dt>
              <dd className={STAT_VALUE}>{formatMoneyLocalized(total, { language })}</dd>
            </div>
          </dl>
        </div>

        {message ? <ScanMessage message={message} undo={messageUndo} /> : null}
      </Card>

      {/* ===== Skanerlangan buyurtmalar ===== */}
      <Card padding="none" title={t("sites.listTitle")}>
        {rows.length ? (
          <SiteOrdersTable
            rows={rows}
            onRemove={handleRemove}
            onEdit={handleEdit}
            onRetry={handleRetry}
            onConfirm={handleConfirm}
            stateOf={stateOf}
            errorOf={errorOf}
            districts={districts}
          />
        ) : (
          <EmptyState
            icon={integration ? ScanLine : Globe}
            title={t("sites.listEmptyTitle")}
            description={t("sites.listEmptyText")}
          />
        )}
      </Card>

      {editing ? (
        <SiteOrderEditDialog
          key={editing.key}
          row={editing}
          districts={districts}
          onClose={closeEdit}
          onSave={saveEdit}
        />
      ) : null}
    </div>
  );
};

/** Boshqa saytga o'tilsa — ro'yxat, navbat va xabar yangidan (`key={integrationId}`). */
const SiteScanRoute = () => {
  const { integrationId } = useParams<{ integrationId: string }>();
  return <SiteScanPage key={integrationId} />;
};

export default memo(SiteScanRoute);
