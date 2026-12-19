// dizayn-v2: superadmin-mails-refused, admin-mails-refused, manager-mails-refused, registrator-mails-refused, courier-mails-refused, courier-mails-tab-switcher-open
import { memo, useCallback, useMemo } from "react";
import { Info, Map as MapIcon, MapPin, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { useSearchParams } from "../../../shared/lib/useSearchParams";
import { canQuickReceiveCancelled } from "../../../app/lib/access";
import { SegmentedControl, Select, TONE_SOFT, type SelectOption } from "../../../shared/ui/primitives";
import { cx } from "../../../shared/lib/cx";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { useUrlState } from "../../../shared/lib/urlState";
import { getPostStatusBadge } from "../detail/lib/postStatus";
import { hasMailBranch, selectMailsBranchColumn, useMailBranchName } from "../model/mailBranchNames";
import { useMailsCardView } from "../model/mailsCardView";
import type { MailsTabBodyProps } from "../model/mailsLayout";
import { toMailListRow, useRefusedMails, type MailListRow } from "../model/mailsLists";
import { buildRegionFilterOptions, regionSearchFilter } from "./lib/regionFilterOptions";
import MailsListBody from "./MailsListBody";
import CancelledQuickReceive from "./quickReceive/CancelledQuickReceive";

/** Ichki tablar (CY4FfGex): «Pochtalar» — avvalgi ro'yxat, «Universal qabul» — skan bilan HQ qabuli. */
type RefusedView = "mails" | "quick";
/** URL: `/mails/refused?view=quick` — yangilansa yoki havola ulashilsa ham o'sha tab. */
const VIEW_PARAM = "view";

/**
 * «RAD ETILGAN POCHTALAR» — `/mails/refused` (dizayn v2).
 *
 * Ma'lumot — `useRefusedMails()` (kuryer: `post/courier/rejected`; qolganlar: `post/rejected`, backend
 * kuryer nomini ham beradi). «Viloyat» filtri — mijoz tomonida, qidiruvli (ega qarori 2026-11-09, «Bugungi» bilan
 * bir xil: `Select searchable`, yozilganda «Barchasi» chiqmaydi — `regionSearchFilter`).
 *
 *  - xodim (`card`, maketlar `superadmin-mails-refused`, `admin-`/`manager-mails-refused`): «Viloyat: Barchasi»,
 *    izoh «Kuryer qaytargan pochtalar…» + xulosa, jadval (Kuryer ustuni bilan; superadmin, admin va registratorda uning o'rnida
 *    «Filial» — `model/mailBranchNames.ts`), holat «Rad etilgan» (danger);
 *  - kuryer (`page`, `courier-mails-refused`): «faqat ko'rish» izohi, 3 ta `StatCard`, «Rad etilgan pochtalar»
 *    kartasi, saralanadigan jadval. Qabulni filial bajaradi — kuryer tafsilotda faqat o'qiydi.
 *  - ega qarori 2026-11-03: kuryer va HQ bo'lmagan filial menejerida jadval o'rnida pochtalar kartalari
 *    (`MailCardsGrid`, `useMailsCardView`; menejer kartasida kuryer nomi); HQ menejeri — jadval.
 *
 * Ochish: `/mails/:id` + `{ fromTab: "refused", type: "refused", fallbackRegionId, fallbackRegionName,
 * expectedOrderCount }` (v1 dagidek).
 *
 * Ichki tablar (CY4FfGex, ega 2026-12-03) — faqat HQ xodimida (`canQuickReceiveCancelled`: superadmin, admin, HQ
 * menejeri / registratori): «Pochtalar» (yuqoridagi ro'yxat, o'zgarishsiz) va «Universal qabul» — bekor qilingan,
 * filialda turgan buyurtmani skanerlash bilan HQ darhol qabul qiladi (viloyat va qaytish pochtasidan qat'i nazar,
 * `CancelledQuickReceive`). Boshqa rollarda tablar yo'q, sahifa avvalgidek.
 */
const RefusedMails = ({ layout }: MailsTabBodyProps) => {
  const { t, i18n } = useTranslation(["mailsShell", "mails"]);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const { isCourier, mails, query } = useRefusedMails();
  const cardView = useMailsCardView();
  const branchColumn = useSelector(selectMailsBranchColumn);
  const branchName = useMailBranchName(branchColumn && hasMailBranch(mails));
  const [regionId, setRegionId] = useUrlState("region", "");
  const canQuick = useSelector(canQuickReceiveCancelled);
  const [searchParams, setSearchParams] = useSearchParams();
  const view: RefusedView = canQuick && searchParams.get(VIEW_PARAM) === "quick" ? "quick" : "mails";
  const setView = useCallback(
    (next: RefusedView) => {
      setSearchParams(
        (previous) => {
          const params = new URLSearchParams(previous);
          if (next === "quick") params.set(VIEW_PARAM, "quick");
          else params.delete(VIEW_PARAM);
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

  const status = useMemo(() => {
    const badge = getPostStatusBadge("canceled");
    return badge ? { tone: badge.tone, label: t(`mails:${badge.labelKey}`) } : null;
  }, [t]);
  const rows = useMemo(
    () =>
      filteredMails.map((mail) =>
        toMailListRow(mail, {
          status,
          regionFallback: (id) => t("mails:regionFallback", { id }),
          branchName: branchColumn ? branchName : undefined,
        }),
      ),
    [branchColumn, branchName, filteredMails, status, t],
  );

  const linkOf = useCallback(
    (row: MailListRow) => ({
      to: `/mails/${row.id}`,
      state: {
        fromTab: "refused",
        type: "refused",
        fallbackRegionId: row.regionId,
        fallbackRegionName: row.regionName,
        expectedOrderCount: row.orders,
      },
    }),
    [],
  );
  const openLabel = useCallback(
    (row: MailListRow) => t(isCourier ? "openCourierMail" : "refused.open", { id: row.displayId }),
    [isCourier, t],
  );

  // Kuryer telefon kartasi nomi (maket `courier-mails-refused`): «Rad etilgan pochta №2476, viloyat, sana,
  // N ta buyurtma, summa — ochish». Xodim kartasida nom kartaning o'z matnidan olinadi.
  const courierCardLabel = useCallback(
    (row: MailListRow) =>
      t("refused.cardLabel", {
        id: row.displayId,
        region: row.regionName,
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
      <p className="min-w-0 text-[13px] text-text">{t("refused.courierNote")}</p>
    </div>
  );

  const viewSwitch = canQuick ? (
    <div className="px-5 pt-4 max-md:px-4">
      <SegmentedControl<RefusedView>
        ariaLabel={t("refused.views.label")}
        size="lg"
        fullWidth
        value={view}
        onValueChange={setView}
        options={[
          { value: "mails", label: t("refused.views.mails") },
          { value: "quick", label: t("refused.views.quick") },
        ]}
      />
    </div>
  ) : null;

  if (view === "quick") {
    return (
      <>
        {viewSwitch}
        <CancelledQuickReceive />
      </>
    );
  }

  const list = (
    <MailsListBody
      layout={layout}
      query={query}
      rows={rows}
      onClearFilter={regionId ? () => setRegionId("") : undefined}
      ariaLabel={t("tabs.refused.title")}
      loadingLabel={t("refused.loading")}
      empty={{ icon: TriangleAlert, title: t("mails:emptyRefused") }}
      filterEmptyTitle={t("mails:refusedRegionFilterEmpty")}
      summaryUnit="regions"
      toolbarStart={
        <>
          <div className="min-w-0 flex-[0_1_260px] max-md:basis-full">{regionSelect("w-full")}</div>
          <p className="min-w-0 flex-[1_1_320px] text-[13px] text-text-muted">{t("refused.hint")}</p>
        </>
      }
      statsLabel={t("tabs.refused.title")}
      courierHead={{
        title: t("tabs.refused.title"),
        description: t("refused.courierDescription"),
        action: <div className="min-w-[200px] flex-[0_1_260px]">{regionSelect("w-full")}</div>,
      }}
      phoneTop={regionSelect("w-full")}
      note={note}
      table={{
        idHeader: t("table.mail"),
        showCourier: !isCourier && !branchColumn,
        showBranch: branchColumn,
        courierCards: isCourier,
        sortable: isCourier,
        linkOf,
        openLabel,
        ...(isCourier ? { cardLabel: courierCardLabel } : {}),
      }}
      cards={cardView ? { showCourier: !isCourier, ...(isCourier ? { cardLabel: courierCardLabel } : {}) } : undefined}
    />
  );

  return viewSwitch ? (
    <>
      {viewSwitch}
      {list}
    </>
  ) : (
    list
  );
};

export default memo(RefusedMails);
