// dizayn-v2: superadmin-mails-refused, admin-mails-refused, manager-mails-refused, registrator-mails-refused, courier-mails-refused, courier-mails-tab-switcher-open
import { memo, useCallback, useMemo } from "react";
import { Info, Map as MapIcon, MapPin, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { useSearchParams } from "../../../shared/lib/useSearchParams";
import { canQuickReceiveCancelled, isHqCourier } from "../../../app/lib/access";
import type { RootState } from "../../../app/config/store";
import { SegmentedControl, Select, TONE_SOFT, type SegmentedOption, type SelectOption } from "../../../shared/ui/primitives";
import { useIsPhone } from "../../../shared/ui/primitives/date/useIsPhone";
import { cx } from "../../../shared/lib/cx";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { useUrlState } from "../../../shared/lib/urlState";
import { selectSeesBranchWaitingRefused, selectSeesSentRefused, useMailsCardView } from "../model/mailsCardView";
import type { MailsTabBodyProps } from "../model/mailsLayout";
import { useBranchWaitingRefusedMails, useOutgoingRefusedMails, useRefusedMails, type MailListRow } from "../model/mailsLists";
import { toRefusedRow } from "../model/refusedRows";
import { buildRegionFilterOptions, regionSearchFilter } from "./lib/regionFilterOptions";
import MailsListBody from "./MailsListBody";
import CancelledQuickReceive from "./quickReceive/CancelledQuickReceive";
import { UnsentCancelledNote } from "./UnsentCancelledNote";

/**
 * Ichki tablar: «Pochtalar» — menga kelganlar; `quick` — HQ «Universal qabul» (CY4FfGex); `sent` — filial menejeri Bosh
 * ofisga jo'natganlari (2026-12-19); `branches` — admin: filiallar hali qabul qilmaganlari (2026-12-20).
 */
type RefusedView = "mails" | "quick" | "sent" | "branches";
/** URL: `/mails/refused?view=quick|sent|branches` — yangilansa yoki havola ulashilsa ham o'sha tab. */
const VIEW_PARAM = "view";

/**
 * «RAD ETILGAN POCHTALAR» — `/mails/refused` (dizayn v2).
 *
 * Ma'lumot — `useRefusedMails()` (kuryer: `post/courier/rejected`; qolganlar: `post/rejected`). «Viloyat» filtri —
 * mijoz tomonida, qidiruvli (ega qarori 2026-11-09, «Bugungi» bilan bir xil: `Select searchable`, yozilganda «Barchasi»
 * chiqmaydi — `regionSearchFilter`). Qator belgilari (holat, «3 kundan beri kutmoqda», «qaytgan») — `model/refusedRows.ts`.
 *
 *  - Bosh ofis xodimi (`card`, jadval): «Kimdan» ustuni — jo'natgan filial va odam. Ilgari «Filial» turardi va hamma
 *    qatorda bir xil «Bosh ofis» edi (2026-12-19). Ichki tab «Universal qabul» (`canQuickReceiveCancelled`, ega
 *    2026-12-03) — filialda turgan bekorni skanerlab darhol qabul qilish (`CancelledQuickReceive`);
 *  - admin va superadmin: «Filiallarda kutmoqda» — kuryer jo'natib, filial hali qabul qilmagan pochtalar, eng ko'p
 *    kutgani tepada (`selectSeesBranchWaitingRefused`). Faqat ko'rish — qabulni filial bajaradi;
 *  - filial menejeri (`card`, kartalar — ega qarori 2026-11-03) va registratori (jadval): ikki guruh «Qabul qilish
 *    kerak» (kuryerlar jo'natgani) va «Bosh ofisga jo'natilgan» (filial jo'natgani, faqat ko'rish). Ilgari filial
 *    jo'natgan pochtasini ko'ra olmasdi (`selectSeesSentRefused`);
 *  - kuryer (`page`, kartalar): ochiqlari tepada, filial oxirgi 14 kunda qabul qilganlari pastda. Faqat ko'rish — qabulni
 *    filial bajaradi; filial olmagani «Filial qabul qilmadi — sizda» deb turadi.
 *
 * Tepada — «N ta bekor hali jo'natilmagan» eslatmasi (`UnsentCancelledNote`: kuryer va jo'nata oladigan menejer).
 * Ochish: `/mails/:id` + `{ fromTab: "refused", type: "refused", fallbackRegionId, fallbackRegionName }`; jo'natilgani —
 * `direction: "outgoing"` bilan (sahifa faqat ko'rish uchun ochiladi), qabul qilingani — tarixi (`view: "old"`).
 */
const RefusedMails = ({ layout }: MailsTabBodyProps) => {
  const { t, i18n } = useTranslation(["mailsShell", "mails"]);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const incoming = useRefusedMails();
  const { isCourier } = incoming;
  const cardView = useMailsCardView();
  const isPhone = useIsPhone();
  const canQuick = useSelector(canQuickReceiveCancelled);
  const toHq = useSelector(isHqCourier);
  const hasSentView = useSelector(selectSeesSentRefused);
  /** Filial registratori ro'yxatni ko'radi, lekin qabul qila olmaydi (server 403) — «qabul qiling» demaymiz. */
  const isBranchRegistrator = useSelector((state: RootState) => state.role.role === "registrator") && hasSentView;
  const outgoing = useOutgoingRefusedMails(hasSentView);
  const hasBranchesView = useSelector(selectSeesBranchWaitingRefused);
  const atBranches = useBranchWaitingRefusedMails(hasBranchesView);
  const [regionId, setRegionId] = useUrlState("region", "");
  const [searchParams, setSearchParams] = useSearchParams();
  const viewParam = searchParams.get(VIEW_PARAM);
  const allowedViews: Record<Exclude<RefusedView, "mails">, boolean> = {
    quick: canQuick,
    sent: hasSentView,
    branches: hasBranchesView,
  };
  const view: RefusedView =
    (["quick", "sent", "branches"] as const).find((option) => option === viewParam && allowedViews[option]) ?? "mails";
  const isSentView = view === "sent";
  const isBranchesView = view === "branches";
  const { mails, query } = isSentView ? outgoing : isBranchesView ? atBranches : incoming;
  const setView = useCallback(
    (next: RefusedView) => {
      setSearchParams(
        (previous) => {
          const params = new URLSearchParams(previous);
          if (next === "mails") params.delete(VIEW_PARAM);
          else params.set(VIEW_PARAM, next);
          // Viloyat ro'yxati har guruhda o'ziniki — eski tanlov bo'sh ro'yxat ko'rsatib qo'ymasin.
          params.delete("region");
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const regionOptions = useMemo<SelectOption[]>(
    () => [{ value: "", label: t("filter.all") }, ...buildRegionFilterOptions(mails)],
    [mails, t],
  );
  const filteredMails = useMemo(
    () => (regionId ? mails.filter((mail) => mail.region?.id === regionId) : mails),
    [mails, regionId],
  );

  const rows = useMemo(() => {
    const audience = isCourier ? "courier" : isSentView ? "outgoing" : isBranchesView ? "branches" : "incoming";
    return filteredMails.map((mail) => toRefusedRow(mail, { audience, toHq, t, language }));
  }, [filteredMails, isBranchesView, isCourier, isSentView, language, t, toHq]);

  const linkOf = useCallback(
    (row: MailListRow) => ({
      to: `/mails/${row.id}`,
      state: {
        fromTab: "refused",
        // Qabul qilingan pochtada ochiq buyurtma qolmaydi — tarixi («Eski» dagidek) ochiladi.
        ...(row.closed ? { view: "old" } : { type: "refused" }),
        fallbackRegionId: row.regionId,
        fallbackRegionName: row.regionName,
        ...(isSentView ? { direction: "outgoing" } : isBranchesView ? { direction: "branches" } : {}),
        ...(row.returnedByHq ? { returnedByHq: true } : {}),
      },
    }),
    [isBranchesView, isSentView],
  );
  const openLabel = useCallback(
    (row: MailListRow) => t(isCourier ? "openCourierMail" : "refused.open", { id: row.displayId }),
    [isCourier, t],
  );

  // Karta havolasi nomi: «Rad etilgan pochta №2476, viloyat, holat, belgilar, sana, N ta buyurtma, summa — ochish».
  const refusedCardLabel = useCallback(
    (row: MailListRow) =>
      t("refused.cardLabel", {
        id: row.displayId,
        region: [row.regionName, row.status?.label, ...(row.marks ?? []).map((mark) => mark.label)]
          .filter(Boolean)
          .join(", "),
        date: formatDateTimeLocalized(row.createdAt, { language }),
        orders: t("table.ordersSub", { count: row.orders, value: formatNumberLocalized(row.orders, { language }) }),
        amount: formatMoneyLocalized(row.amount, { language }),
      }),
    [language, t],
  );

  const regionSelect = (className: string) => (
    <Select
      aria-label={t("filter.region")}
      inlineLabel={t("filter.region")}
      icon={isCourier ? MapIcon : MapPin}
      searchable
      filter={regionSearchFilter}
      options={regionOptions}
      value={regionId}
      onChange={(value) => setRegionId(value ?? "")}
      className={className}
    />
  );

  // Kuryer izohi (`.el-alert.el-tone-info`): ikonka ton rangida, matn neytral.
  const note = (
    <div role="note" className={cx("flex items-start gap-3 rounded-xl px-4 py-3", TONE_SOFT.info)}>
      <Info aria-hidden="true" size={18} strokeWidth={2} className="mt-px shrink-0" />
      <p className="min-w-0 text-[13px] text-text">{t(toHq ? "refused.courierNoteHq" : "refused.courierNote")}</p>
    </div>
  );

  /** «Qabul qilish kerak · 3» — son faqat hali qabul qilinmaganlari. */
  /** Telefonda to'liq nom («Bosh ofisga jo'natilgan · 2») yarim kenglikka sig'maydi — qisqasi, ekran o'quvchiga to'liq. */
  const groupOption = (
    value: RefusedView,
    key: "incoming" | "sent" | "branches",
    list: { isLoaded: boolean; openCount: number },
  ): SegmentedOption<RefusedView> => {
    const withCount = (label: string) =>
      list.isLoaded ? `${label} · ${formatNumberLocalized(list.openCount, { language })}` : label;
    const full = withCount(t(`refused.views.${key}`));
    return isPhone ? { value, label: withCount(t(`refused.views.${key}Short`)), ariaLabel: full } : { value, label: full };
  };

  const viewOptions: SegmentedOption<RefusedView>[] | null = canQuick
    ? [
        { value: "mails", label: t("refused.views.mails") },
        ...(hasBranchesView ? [groupOption("branches", "branches", atBranches)] : []),
        { value: "quick", label: t("refused.views.quick") },
      ]
    : hasSentView
      ? [
          groupOption("mails", "incoming", incoming),
          groupOption("sent", "sent", outgoing),
        ]
      : null;

  const viewSwitch = viewOptions ? (
    <div className="px-5 pt-4 max-md:px-4">
      <SegmentedControl<RefusedView>
        ariaLabel={t("refused.views.label")}
        size="lg"
        fullWidth
        value={view}
        onValueChange={setView}
        options={viewOptions}
      />
    </div>
  ) : null;

  const list = (
    <MailsListBody
      layout={layout}
      query={query}
      rows={rows}
      onClearFilter={regionId ? () => setRegionId("") : undefined}
      ariaLabel={t("tabs.refused.title")}
      loadingLabel={t("refused.loading")}
      empty={{
        icon: TriangleAlert,
        title: t(
          isSentView ? "refused.empty.sentTitle" : isBranchesView ? "refused.empty.branchesTitle" : "mails:emptyRefused",
        ),
        description: t(
          `refused.empty.${toHq ? "courierHq" : isCourier ? "courier" : isSentView ? "sent" : isBranchesView ? "branches" : canQuick ? "hq" : "incoming"}`,
        ),
      }}
      filterEmptyTitle={t("mails:refusedRegionFilterEmpty")}
      summaryUnit="regions"
      toolbarStart={
        <>
          <div className="min-w-0 flex-[0_1_260px] max-md:basis-full">{regionSelect("w-full")}</div>
          <p className="min-w-0 flex-[1_1_320px] text-[13px] text-text-muted">
            {t(
              isSentView
                ? "refused.hintSent"
                : isBranchesView
                  ? "refused.hintBranches"
                  : canQuick
                    ? "refused.hintHq"
                    : isBranchRegistrator
                      ? "refused.hintManager"
                      : "refused.hint",
            )}
          </p>
        </>
      }
      statsLabel={t("refused.openStats")}
      courierHead={{
        title: t("tabs.refused.title"),
        description: t(toHq ? "refused.courierDescriptionHq" : "refused.courierDescription"),
        action: <div className="min-w-[200px] flex-[0_1_260px]">{regionSelect("w-full")}</div>,
      }}
      phoneTop={regionSelect("w-full")}
      note={note}
      table={{
        idHeader: t("table.mail"),
        showCourier: false,
        showSender: !isCourier,
        senderHeader: isBranchesView ? t("table.branch") : undefined,
        courierCards: isCourier,
        sortable: isCourier,
        linkOf,
        openLabel,
      }}
      cards={
        cardView
          ? { showCourier: !isCourier && !isSentView, showSender: isSentView, cardLabel: refusedCardLabel }
          : undefined
      }
    />
  );

  return (
    <>
      <UnsentCancelledNote className={isCourier ? undefined : "mx-5 mt-4 max-md:mx-4"} />
      {viewSwitch}
      {view === "quick" ? <CancelledQuickReceive /> : list}
    </>
  );
};

export default memo(RefusedMails);
