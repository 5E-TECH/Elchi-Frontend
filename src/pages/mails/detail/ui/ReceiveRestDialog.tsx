// dizayn-v2: (maket yo'q) manager-mails-detail-receive, courier-mails-detail-receive, manager-mails-detail-refused-receive
import { useId, useState } from "react";
import { Check, ClipboardCheck, type LucideIcon, PackageOpen, PackageX, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cx } from "../../../../shared/lib/cx";
import { formatNumberLocalized } from "../../../../shared/lib/formatMoney";
import { Button, Dialog } from "../../../../shared/ui/primitives";
import { listOrderIds, type ReceiveRest, type RestChoice } from "../model/useReceiveFlow";

/**
 * Birinchisi — sukut. Yangi pochtada — hech narsa o'zgarmaydigan «keyin»; bekor pochtada — «qabul qilinmadi, jo'natuvchiga
 * qaytsin» (ega 2026-12-20, BeePost kabi): kelmagan buyurtma kuryer ko'ziga tashlanishi kerak, pochtada osilib qolmaydi.
 */
const CHOICES: Record<ReceiveRest["kind"], readonly { value: RestChoice; icon: LucideIcon }[]> = {
  post: [
    { value: "later", icon: PackageOpen },
    { value: "missing", icon: PackageX },
  ],
  refused: [
    { value: "return", icon: RotateCcw },
    { value: "stay", icon: PackageOpen },
  ],
  // Qaytaradigan joy noma'lum — qolgani faqat pochtada turadi (oyna nima bo'lishini aytadi, staging 2026-12-24).
  refusedStay: [{ value: "stay", icon: PackageOpen }],
};

/** `.el-choice-card` — `SendPostModal` dagi bilan bir xil. */
const CARD =
  "flex min-h-16 min-w-0 cursor-pointer items-start gap-3 rounded-xl border border-border-strong bg-surface px-3.5 py-3 text-sm " +
  "transition-[background-color,border-color] duration-150 motion-reduce:transition-none " +
  "hover:bg-row-hover has-[:checked]:border-action has-[:checked]:bg-action-soft " +
  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-action";

type Props = {
  /** `null` — oyna yopiq. */
  value: ReceiveRest | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (choice: RestChoice) => void;
};

/**
 * BELGILANMAGANLAR BILAN NIMA QILAMIZ? — pochtani qabul qilishda hammasi belgilanmagan bo'lsa (2026-12-19).
 *
 * Ilgari belgilanmaganlar ogohlantirishsiz «kelmagan» (yangi pochta) yoki kuryerga qaytgan (bekor pochta) bo'lardi. Endi
 * soni va raqamlari aytiladi, ikki tanlovdan biri aniq olinadi. Hech biri qabul qilinmasa («Hech biri kelmadi») — tanlov
 * yo'q, faqat nima bo'lishi yoziladi. Maket yo'q — eng yaqini `*-mails-detail-send-dialog` (tanlov kartalari).
 */
export const ReceiveRestDialog = ({ value, busy, onClose, onSubmit }: Props) => {
  const { t, i18n } = useTranslation("mails");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const count = (amount: number) => formatNumberLocalized(amount, { language });
  const group = useId();
  const [choice, setChoice] = useState<RestChoice>("later");
  const [shown, setShown] = useState(value);
  // Har ochilishda sukut tanlov (render paytida, React tavsiyasi); yopilish animatsiyasida matn o'chib qolmaydi.
  if (value !== null && value !== shown) {
    setShown(value);
    setChoice(CHOICES[value.kind][0].value);
  }
  if (!shown) return null;

  const restCount = count(shown.restIds.length);
  const receivedCount = count(shown.receivedIds.length);
  const nothingReceived = shown.receivedIds.length === 0;
  /** Bekor pochtada matn kimga qaytishiga qarab: `return.courier.*` / `return.branch.*`. */
  const optionText = (option: RestChoice, part: "title" | "hint") => {
    if (option !== "return" || shown.kind !== "refused") return t(`detailPage.receiveRest.${option}.${part}`);
    const { to, name } = shown.target;
    return t(`detailPage.receiveRest.return.${to}.${part}`, {
      name: name ?? t(`detailPage.receiveRest.return.${to}.fallback`),
    });
  };
  const numbers = (
    <p className="m-0 text-[13px] text-text-muted" data-testid="receive-rest-orders">
      {listOrderIds(shown.restIds)}
    </p>
  );

  return (
    <Dialog
      open={value !== null}
      onClose={onClose}
      busy={busy}
      icon={ClipboardCheck}
      iconTone="warning"
      title={t(nothingReceived ? "detailPage.receiveRest.noneTitle" : "detailPage.receiveRest.title", { value: restCount })}
      description={
        nothingReceived
          ? optionText("return", "hint")
          : t(shown.kind === "refusedStay" ? "detailPage.receiveRest.stayOnlyDescription" : "detailPage.receiveRest.description", {
              value: receivedCount,
            })
      }
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t("common:cancel")}
          </Button>
          <Button
            leftIcon={nothingReceived ? RotateCcw : Check}
            loading={busy}
            loadingText={t("detailPage.receiveRest.loading")}
            onClick={() => onSubmit(choice)}
          >
            {nothingReceived
              ? t("detailPage.receiveRest.submitNone", { value: restCount })
              : t("detailPage.receiveRest.submit", { value: receivedCount })}
          </Button>
        </>
      }
    >
      {nothingReceived ? (
        numbers
      ) : (
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0" disabled={busy}>
          <legend className="mb-2 p-0 text-xs font-semibold uppercase tracking-[.05em] text-text-muted">
            {t("detailPage.receiveRest.legend", { value: restCount })}
          </legend>
          <div className="-mt-1 mb-1">{numbers}</div>
          {CHOICES[shown.kind].map(({ value: option, icon: Icon }) => (
            <label key={option} className={CARD}>
              <input
                type="radio"
                name={group}
                value={option}
                checked={choice === option}
                onChange={() => setChoice(option)}
                aria-labelledby={`${group}-${option}-title`}
                aria-describedby={`${group}-${option}`}
                className="mt-0.5 size-[18px] shrink-0 cursor-pointer accent-action"
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span id={`${group}-${option}-title`} className="font-semibold text-text">
                  {optionText(option, "title")}
                </span>
                <span id={`${group}-${option}`} className="text-[13px] text-text-muted">
                  {optionText(option, "hint")}
                </span>
              </span>
              <Icon
                size={18}
                aria-hidden="true"
                className={cx("mt-0.5 shrink-0", choice === option ? "text-action-fg" : "text-text-subtle")}
              />
            </label>
          ))}
        </fieldset>
      )}
    </Dialog>
  );
};
