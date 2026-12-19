// dizayn-v2: superadmin-notifications-sms-report (eng yaqin maket — jadval + davr; alohida maket yo'q)
import { useMemo } from "react";
import { FunnelX, MailCheck, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  useRetrySmsUndelivered,
  useSmsUndelivered,
  type SmsMessageClass,
  type SmsUndeliveredItem,
} from "../../../entities/sms";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatPhone } from "../../../shared/lib/formatPhone";
import { notify } from "../../../shared/lib/notify";
import { usePagination } from "../../../shared/lib/usePagination";
import { useUrlDateRange, useUrlSearch, useUrlState } from "../../../shared/lib/urlState";
import {
  Badge,
  Button,
  Card,
  DataTable,
  DateRange,
  EmptyState,
  ErrorState,
  Pagination,
  QueryBoundary,
  Select,
  SkeletonTable,
  TextInput,
  useConfirm,
  type DataTableColumn,
  type DatePresetKey,
  type SelectOption,
} from "../../../shared/ui/primitives";
import { addDays, reportQueryRange, tashkentDay } from "../lib/smsReport";

const PAGE_SIZES = [20, 50, 100] as const;
const RESETS_PAGE = ["page"] as const;
/** Backend raqam bo'yicha qidiruvni kamida 4 raqamdan boshlaydi. */
const SEARCH_MIN_DIGITS = 4;
/** Maydondagi matn → so'rovdagi raqam (kalta bo'lsa — qidiruvsiz). */
const toPhoneSearch = (text: string) => {
  const digits = text.replace(/\D/g, "");
  return digits.length >= SEARCH_MIN_DIGITS ? digits : "";
};
const CLASSES: SmsMessageClass[] = ["transactional", "promo", "security"];

/** Davr doim bor (bo'sh oraliq yo'q) — «Barchasi» tez tanlovi bu yerda hech narsa qilmasdi, shuning uchun yo'q. */
const RANGE_PRESETS: readonly DatePresetKey[] = ["today", "week", "month"];

const defaultRange = () => {
  const to = tashkentDay();
  return { from: addDays(to, -6), to };
};

/**
 * YETKAZILMAGAN SMS'LAR (2026-12-19 tekshiruv BE-10). Avval yiqilgan SMS faqat bazada qolardi — admin uni ko'rmasdi
 * ham, qayta yubora olmasdi ham. Endi: davr (sukut — oxirgi 7 kun), raqam bo'yicha qidiruv, SMS turi; har qatorda
 * nega yetmagani va «Qayta yuborish» (faqat backend `retryable` desa). Tasdiq kodi / parol matni hech qachon
 * ko'rsatilmaydi va qayta yuborilmaydi — foydalanuvchi yangi kodni o'zi so'raydi.
 */
const SmsUndeliveredTab = () => {
  const { t, i18n } = useTranslation("sms");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const confirm = useConfirm();
  const retry = useRetrySmsUndelivered();
  const today = tashkentDay();

  const [range, setRange] = useUrlDateRange(defaultRange(), { resets: RESETS_PAGE });
  const {
    text: searchInput,
    value: search,
    setText: setSearchInput,
    commit: commitSearch,
  } = useUrlSearch({ resets: RESETS_PAGE, normalize: toPhoneSearch });
  const [messageClass, setMessageClass] = useUrlState<SmsMessageClass | "">("class", "", { allowed: CLASSES, resets: RESETS_PAGE });
  const { page, limit: pageSize, setPage, setLimit: setPageSize } = usePagination({
    key: "sms",
    defaultLimit: PAGE_SIZES[0],
    allowedLimits: PAGE_SIZES,
  });

  const queryRange = reportQueryRange(range.from, range.to);
  const query = useSmsUndelivered(
    {
      from: queryRange.from,
      to: queryRange.to,
      search: search || undefined,
      message_class: messageClass || undefined,
      page,
      limit: pageSize,
    },
    { silentError: true },
  );

  const filtered = Boolean(search || messageClass);
  const clearFilters = () => {
    commitSearch("");
    setMessageClass("");
  };

  const classOptions = useMemo<SelectOption<SmsMessageClass | "">[]>(
    () => [
      { value: "", label: t("undelivered.classAll") },
      ...CLASSES.map((value) => ({ value, label: t(`class.${value}`) })),
    ],
    [t],
  );

  const onRetry = async (item: SmsUndeliveredItem) => {
    const ok = await confirm({
      title: t("undelivered.retryTitle"),
      description: t("undelivered.retryDescription", { phone: formatPhone(item.to) }),
      note: item.message_class === "promo" ? t("undelivered.retryPromoNote") : t("undelivered.retryNote"),
      confirmLabel: t("undelivered.retry"),
      confirmIcon: RotateCcw,
      icon: RotateCcw,
      loadingLabel: t("undelivered.retrying"),
      onConfirm: () => retry.mutateAsync(item.id),
    });
    if (ok) notify.success(t("undelivered.retried"));
  };

  const time = (value: string) => formatDateTimeLocalized(value, { language });
  const text = (item: SmsUndeliveredItem) =>
    item.text === null ? (
      <span className="text-[13px] italic text-text-muted">{t("undelivered.secretText")}</span>
    ) : (
      <span className="line-clamp-2 text-[13px] text-text [overflow-wrap:anywhere]" title={item.text}>
        {item.text}
      </span>
    );
  const action = (item: SmsUndeliveredItem, fullWidth = false) =>
    item.retryable ? (
      <Button
        size="sm"
        variant="secondary"
        leftIcon={RotateCcw}
        fullWidth={fullWidth}
        onClick={() => void onRetry(item)}
        aria-label={t("undelivered.retryFor", { phone: formatPhone(item.to) })}
      >
        {t("undelivered.retry")}
      </Button>
    ) : (
      <span className="text-[13px] text-text-muted">
        {t(`undelivered.notRetryable.${item.not_retryable_reason ?? "reason"}`)}
      </span>
    );

  const columns: DataTableColumn<SmsUndeliveredItem>[] = [
    {
      id: "created",
      header: t("undelivered.colTime"),
      cell: (item) => <span className="whitespace-nowrap text-[13px] text-text">{time(item.created_at)}</span>,
    },
    {
      id: "phone",
      header: t("undelivered.colPhone"),
      cell: (item) => <span className="whitespace-nowrap font-semibold text-text">{formatPhone(item.to)}</span>,
    },
    {
      id: "class",
      header: t("undelivered.colClass"),
      cell: (item) => <Badge>{t(`class.${item.message_class}`)}</Badge>,
    },
    { id: "text", header: t("undelivered.colText"), cell: text },
    {
      id: "reason",
      header: t("undelivered.colReason"),
      cell: (item) => <span className="text-[13px] text-text">{t(`undelivered.reason.${item.reason}`)}</span>,
    },
    { id: "action", header: t("undelivered.colAction"), cell: (item) => action(item) },
  ];

  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <DateRange
          aria-label={t("undelivered.range")}
          value={range}
          max={today}
          clearable={false}
          presets={RANGE_PRESETS}
          onChange={(next) => {
            if (next.from && next.to) setRange({ from: next.from, to: next.to });
          }}
          className="w-full max-w-[300px] max-md:max-w-none"
        />
        <div className="w-[260px] min-w-0 max-md:w-full">
          <TextInput
            mode="search"
            value={searchInput}
            onValueChange={setSearchInput}
            placeholder={t("undelivered.searchPlaceholder")}
            aria-label={t("undelivered.search")}
            inputMode="tel"
          />
        </div>
        <div className="w-[240px] min-w-0 max-md:w-full">
          <Select<SmsMessageClass | "">
            options={classOptions}
            value={messageClass}
            onChange={(value) => setMessageClass(value ?? "")}
            inlineLabel={t("undelivered.class")}
            aria-label={t("undelivered.class")}
            className="w-full"
          />
        </div>
      </div>
      <p className="text-xs text-text-muted">{t("undelivered.hint")}</p>

      <QueryBoundary
        query={query}
        isEmpty={(data) => data.items.length === 0}
        loadingLabel={t("undelivered.loading")}
        loading={<SkeletonTable rows={6} columns={6} />}
        empty={
          <Card>
            {filtered ? (
              <EmptyState
                icon={FunnelX}
                title={t("undelivered.emptyFiltered")}
                description={t("undelivered.emptyFilteredHint")}
                action={
                  <Button variant="secondary" onClick={clearFilters}>
                    {t("undelivered.clearFilters")}
                  </Button>
                }
              />
            ) : (
              <EmptyState icon={MailCheck} title={t("undelivered.empty")} description={t("undelivered.emptyHint")} />
            )}
          </Card>
        }
        error={(error, retryLoad) => (
          <Card>
            <ErrorState error={error} title={t("undelivered.loadError")} onRetry={retryLoad} />
          </Card>
        )}
      >
        {(data) => (
          <Card
            padding="none"
            footer={
              <Pagination
                page={data.meta.page}
                pageSize={pageSize}
                total={data.meta.total}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
                pageSizeOptions={PAGE_SIZES}
                summary={(summary) => t("undelivered.pagination", summary)}
              />
            }
          >
            <DataTable
              rows={data.items}
              columns={columns}
              getRowKey={(item) => item.id}
              label={t("undelivered.title")}
              density="compact"
              busy={query.isPlaceholderData}
              renderCard={(item) => (
                <div className="flex min-w-0 flex-col gap-2 px-4 py-3" data-sms-undelivered={item.id}>
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <span className="font-semibold text-text">{formatPhone(item.to)}</span>
                    <Badge>{t(`class.${item.message_class}`)}</Badge>
                  </div>
                  <span className="text-xs text-text-muted">{time(item.created_at)}</span>
                  <span className="text-[13px] font-semibold text-text">{t(`undelivered.reason.${item.reason}`)}</span>
                  {text(item)}
                  {action(item, true)}
                </div>
              )}
            />
          </Card>
        )}
      </QueryBoundary>
    </>
  );
};

export default SmsUndeliveredTab;
