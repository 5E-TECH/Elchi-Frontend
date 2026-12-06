// dizayn-v2: superadmin-integrations-market-link, admin-integrations-market-link
import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link2 } from "lucide-react";
import { useMarkets } from "../../../entities/markets";
import { usePartnerActions, type PartnerMarketRow } from "../../../entities/partners";
import { FULL_LIST_LIMIT } from "../../../shared/config/listLimits";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { notify } from "../../../shared/lib/notify";
import { isCompleteUzbekistanPhone } from "../../../shared/lib/phone";
import {
  Button,
  Dialog,
  Field,
  SegmentedControl,
  Select,
  TextInput,
  type SelectOption,
} from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import {
  buildLinkPayload,
  marketLinkConflict,
  type MarketLinkConflict,
  type MarketLinkForm,
  type MarketLinkMode,
} from "./partnerModel";

/**
 * «SOTUVCHINI MARKETGA BOG'LASH» (maket `*-market-link`): marketplace sotuvchisi uchun Elchi marketi — yangisini yaratish
 * (`mode: create` — nom, telefon, ixtiyoriy tarif) yoki mavjudiga bog'lash (`mode: link` — market ro'yxatidan, qidiruv
 * bilan). Ro'yxat qatoridan ochilsa sotuvchi ID qulflangan. 409 — o'z matni (sotuvchi band, market boshqa hamkorda,
 * sotuvchi ilgari boshqa marketga bog'langan).
 */
const marketList = (raw: unknown): Array<Record<string, unknown>> => {
  const data = (raw as { data?: { items?: unknown[] } | unknown[] } | undefined)?.data;
  if (Array.isArray(data)) return data as Array<Record<string, unknown>>;
  const items = (data as { items?: unknown[] } | undefined)?.items;
  return Array.isArray(items) ? (items as Array<Record<string, unknown>>) : [];
};

export const MarketLinkDialog = ({
  open,
  partnerId,
  partnerName,
  seller,
  onClose,
}: {
  open: boolean;
  partnerId: string;
  partnerName: string;
  /** Ro'yxat qatoridan — sotuvchi ma'lum (ID qulflanadi, nom oldindan yoziladi). */
  seller: PartnerMarketRow | null;
  onClose: () => void;
}) => {
  const { t } = useTranslation("integrations");
  const { linkMarket } = usePartnerActions();
  const { useGetMarkets } = useMarkets();
  const [form, setForm] = useState<MarketLinkForm>(() => ({
    mode: "create",
    sellerId: seller?.external_seller_id ?? "",
    marketId: "",
    name: seller?.seller_name ?? "",
    phone: "",
    tariffHome: "",
    tariffCenter: "",
  }));
  const [touched, setTouched] = useState(false);
  const [conflict, setConflict] = useState<MarketLinkConflict | null>(null);
  const marketsQuery = useGetMarkets({ limit: FULL_LIST_LIMIT }, open && form.mode === "link");
  const options = useMemo<SelectOption[]>(
    () =>
      marketList(marketsQuery.data).map((market) => ({
        value: String(market.id),
        label: String(market.name ?? market.username ?? `#${String(market.id)}`),
      })),
    [marketsQuery.data],
  );

  const set = (patch: Partial<MarketLinkForm>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setConflict(null);
  };

  const sellerError = touched && !form.sellerId.trim() ? t("partners.link.sellerRequired") : undefined;
  const nameError = touched && form.mode === "create" && !form.name.trim() ? t("partners.link.nameRequired") : undefined;
  const phoneError =
    touched && form.mode === "create" && !isCompleteUzbekistanPhone(form.phone) ? t("partners.link.phoneRequired") : undefined;
  const marketError = touched && form.mode === "link" && !form.marketId ? t("partners.link.marketRequired") : undefined;
  const valid =
    Boolean(form.sellerId.trim()) &&
    (form.mode === "link" ? Boolean(form.marketId) : Boolean(form.name.trim()) && isCompleteUzbekistanPhone(form.phone));

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    setTouched(true);
    if (!valid || linkMarket.isPending) return;
    linkMarket.mutate(
      { partnerId, dto: buildLinkPayload(form) },
      {
        onSuccess: () => {
          notify.success(t(form.mode === "create" ? "partners.link.created" : "partners.link.linked"));
          onClose();
        },
        onError: (error) => {
          const kind = marketLinkConflict(error);
          if (kind) setConflict(kind);
          else notify.error(t("partners.link.failed"), { description: getBackendErrorMessage(error) || undefined });
        },
      },
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={linkMarket.isPending}
      title={t("partners.link.title")}
      description={[partnerName, seller?.external_seller_id].filter(Boolean).join(" · ")}
      icon={Link2}
      size="md"
      onSubmit={submit}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={linkMarket.isPending}>
            {t("partners.link.cancel")}
          </Button>
          <Button type="submit" loading={linkMarket.isPending} disabled={touched && !valid}>
            {t("partners.link.submit")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {conflict ? (
          <InlineAlert tone="danger" title={t("partners.link.conflictTitle")}>
            {t(`partners.link.conflict.${conflict}`)}
          </InlineAlert>
        ) : null}
        <Field label={t("partners.link.seller")} required error={sellerError} readOnly={Boolean(seller)}>
          <TextInput
            value={form.sellerId}
            onValueChange={(sellerId) => set({ sellerId })}
            readOnly={Boolean(seller)}
            placeholder="seller_1240"
            className="font-mono"
            autoComplete="off"
          />
        </Field>
        <Field label={t("partners.link.mode")} labelAs="span">
          <SegmentedControl<MarketLinkMode>
            ariaLabel={t("partners.link.mode")}
            value={form.mode}
            onValueChange={(mode) => set({ mode })}
            options={[
              { value: "create", label: t("partners.link.modeCreate") },
              { value: "link", label: t("partners.link.modeLink") },
            ]}
          />
        </Field>
        {form.mode === "create" ? (
          <>
            <Field label={t("partners.link.name")} required error={nameError}>
              <TextInput value={form.name} onValueChange={(name) => set({ name })} maxLength={255} />
            </Field>
            <Field label={t("partners.link.phone")} required error={phoneError}>
              <TextInput mode="phone" value={form.phone} onValueChange={(phone) => set({ phone })} />
            </Field>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(180px,100%),1fr))] gap-4">
              <Field label={t("partners.link.tariffHome")} hint={t("partners.link.tariffHint")}>
                <TextInput mode="money" value={form.tariffHome} onValueChange={(tariffHome) => set({ tariffHome })} />
              </Field>
              <Field label={t("partners.link.tariffCenter")} hint={t("partners.link.tariffHint")}>
                <TextInput mode="money" value={form.tariffCenter} onValueChange={(tariffCenter) => set({ tariffCenter })} />
              </Field>
            </div>
          </>
        ) : (
          <Field label={t("partners.link.market")} labelAs="span" required error={marketError} hint={t("partners.link.marketHint")}>
            <Select
              searchable
              options={options}
              value={form.marketId || null}
              onChange={(value) => set({ marketId: value ?? "" })}
              loading={marketsQuery.isLoading}
              placeholder={t("partners.link.marketPlaceholder")}
            />
          </Field>
        )}
      </div>
    </Dialog>
  );
};
