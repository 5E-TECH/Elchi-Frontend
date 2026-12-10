import { useEffect, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import type { RootState } from "../../../app/config/store";
import type { Branch } from "../../../entities/branch";
import { useUpdateBranchSaleConfirmHours } from "../../../features/branch-edit";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { notify } from "../../../shared/lib/notify";
import { Button, Card, Field, TextInput } from "../../../shared/ui/primitives";

/** Backend sukuti — soat yozilmagan filial uchun (`sale-amounts.ts` MARKET_SALE_CONFIRM_HOURS). */
export const DEFAULT_SALE_CONFIRM_HOURS = 48;
const MAX_SALE_CONFIRM_HOURS = 720;

const toDraft = (hours: number | null | undefined) => (hours == null ? "" : String(hours));

/**
 * «Market pulini tasdiqlash muddati» (ega 2026-12-11: «Xorazm 72, Andijon 48, Toshkent 24 soat»). Shu filial sotgan
 * buyurtma puli market bosh sahifasida va HQ market kartasida shuncha soatdan keyin «Tasdiqlangan»ga o'tadi; bo'sh —
 * 48. Faqat superadmin/admin; HQ ham (HQ kuryerlari sotgani uchun). Menejer panelidagi 24 soatga ta'sir qilmaydi.
 */
const BranchSaleConfirmCard = ({ branch }: { branch: Branch }) => {
  const { t } = useTranslation("branches");
  const role = useSelector((state: RootState) => state.role.role);
  const update = useUpdateBranchSaleConfirmHours();
  const saved = branch.sale_confirm_hours ?? null;
  const [draft, setDraft] = useState(() => toDraft(saved));

  useEffect(() => {
    setDraft(toDraft(saved));
  }, [saved]);

  if (role !== "superadmin" && role !== "admin") return null;

  const trimmed = draft.trim();
  const next = trimmed === "" ? null : Number(trimmed);
  const invalid =
    next !== null && (!Number.isInteger(next) || next < 0 || next > MAX_SALE_CONFIRM_HOURS);
  const changed = next !== saved;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (invalid || !changed) return;
    try {
      await update.mutateAsync({ id: branch.id, sale_confirm_hours: next });
      notify.success(
        next === null
          ? t("v2.detail.saleConfirmReset", { hours: DEFAULT_SALE_CONFIRM_HOURS })
          : t("v2.detail.saleConfirmSaved", { hours: next }),
      );
    } catch (error) {
      notify.error(t("v2.detail.saleConfirmError"), { description: getBackendErrorMessage(error) });
    }
  };

  return (
    <Card as="section" title={t("v2.detail.saleConfirmTitle")} padding="none">
      <form
        onSubmit={(event) => void submit(event)}
        className="flex items-end gap-3 px-5 py-4 max-md:flex-col max-md:items-stretch max-md:px-4"
        noValidate
      >
        <Field
          className="min-w-0 flex-1"
          label={t("v2.detail.saleConfirmLabel")}
          hint={t("v2.detail.saleConfirmHint", { hours: DEFAULT_SALE_CONFIRM_HOURS })}
          error={
            invalid ? t("v2.detail.saleConfirmInvalid", { max: MAX_SALE_CONFIRM_HOURS }) : undefined
          }
        >
          <TextInput
            mode="number"
            autoComplete="off"
            maxLength={3}
            placeholder={String(DEFAULT_SALE_CONFIRM_HOURS)}
            suffix={t("v2.detail.saleConfirmUnit")}
            value={draft}
            onValueChange={setDraft}
            className="md:max-w-48"
          />
        </Field>
        <Button
          type="submit"
          leftIcon={Check}
          loading={update.isPending}
          disabled={!changed || invalid}
        >
          {t("v2.detail.saleConfirmSave")}
        </Button>
      </form>
    </Card>
  );
};

export default BranchSaleConfirmCard;
