import { ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  ADMIN_HANDOVER_COMMENT_MAX,
  ADMIN_HANDOVER_OTHER_COMMENT_MIN,
  ADMIN_HANDOVER_REASONS,
} from "../../../../entities/order";
import { cx } from "../../../../shared/lib/cx";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../../shared/lib/formatMoney";
import { Button, Dialog, Field, TextInput } from "../../../../shared/ui/primitives";
import { DetailAlert } from "../../components/detail/DetailAlert";
import { adminHandoverInputError } from "../bulkHandover";

/**
 * «QR'siz topshirish» — faqat superadmin, market QR / PIN'i yo'q paytda belgilanganlarni topshirish (ega qarori
 * 2026-12-08). Sabab — yopiq ro'yxat (backend `ADMIN_HANDOVER_REASONS` kodi; yorliq `status:cancelReturn.adminReason.*`),
 * «Boshqa sabab» uchun izoh majburiy (kamida 5 belgi), izoh ko'pi bilan 200 belgi. Tugma qoida bajarilmaguncha o'chiq.
 * Ogohlantirish: amal qaytarilmaydi, har buyurtma tarixiga sabab va xodim nomi bilan yoziladi.
 */
type AdminHandoverDialogProps = {
  open: boolean;
  marketName: string;
  count: number;
  sum: number;
  reason: string;
  comment: string;
  onReasonChange: (reason: string) => void;
  onCommentChange: (comment: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
};

export const AdminHandoverDialog = ({
  open,
  marketName,
  count,
  sum,
  reason,
  comment,
  onReasonChange,
  onCommentChange,
  onCancel,
  onConfirm,
}: AdminHandoverDialogProps) => {
  const { t, i18n } = useTranslation(["newOrders", "status"]);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const value = formatNumberLocalized(count, { language });
  const inputError = adminHandoverInputError(reason, comment);
  const commentRequired = reason === "other";
  const commentError =
    inputError === "commentTooLong"
      ? t("cancelled.admin.commentTooLong", { max: ADMIN_HANDOVER_COMMENT_MAX })
      : undefined;

  return (
    <Dialog
      open={open}
      onClose={onCancel}
      size="md"
      icon={ShieldAlert}
      iconTone="warning"
      title={t("cancelled.admin.title")}
      description={t("cancelled.admin.description")}
      onSubmit={(event) => {
        event.preventDefault();
        if (inputError === null) onConfirm();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} className="flex-[1_1_auto]">
            {t("cancelled.admin.cancel")}
          </Button>
          <Button type="submit" leftIcon={ShieldAlert} disabled={inputError !== null} className="flex-[1_1_auto]">
            {t("cancelled.admin.confirm", { value })}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-1 rounded-xl bg-sunken px-4 py-3.5">
        <span className="min-w-0 text-sm font-semibold text-text">{marketName}</span>
        <span className="text-[13px] text-text-muted">
          {t("cancelled.admin.summary", { count, value, sum: formatMoneyLocalized(sum, { language }) })}
        </span>
      </div>

      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-2 p-0 text-[13px] font-semibold text-text">
          {t("cancelled.admin.reasonLabel")}{" "}
          <span aria-hidden="true" className="text-danger-fg">
            *
          </span>
        </legend>
        {ADMIN_HANDOVER_REASONS.map((code) => {
          const checked = code === reason;
          return (
            <label
              key={code}
              className={cx(
                "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13px] text-text",
                "transition-[background-color,border-color] duration-150 motion-reduce:transition-none",
                checked ? "border-action bg-action-soft font-semibold" : "border-border-strong bg-surface font-medium hover:border-text-subtle",
              )}
            >
              <input
                type="radio"
                name="cancelled-admin-reason"
                value={code}
                checked={checked}
                required
                onChange={() => onReasonChange(code)}
                className="size-[18px] shrink-0 cursor-pointer accent-action"
              />
              {t(`cancelReturn.adminReason.${code}`, { ns: "status" })}
            </label>
          );
        })}
      </fieldset>

      <Field
        label={t("cancelled.admin.commentLabel")}
        required={commentRequired}
        optional={!commentRequired}
        hint={
          commentRequired
            ? t("cancelled.admin.commentHintRequired", { min: ADMIN_HANDOVER_OTHER_COMMENT_MIN })
            : t("cancelled.admin.commentHint")
        }
        error={commentError}
      >
        <TextInput
          multiline
          rows={3}
          name="admin-handover-comment"
          value={comment}
          onValueChange={onCommentChange}
          placeholder={t("cancelled.admin.commentPlaceholder")}
          maxLength={ADMIN_HANDOVER_COMMENT_MAX}
        />
      </Field>

      <DetailAlert tone="warning" icon={ShieldAlert} role="note" compact>
        {t("cancelled.admin.warning")}
      </DetailAlert>
    </Dialog>
  );
};
