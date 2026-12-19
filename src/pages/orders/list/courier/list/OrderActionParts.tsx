// dizayn-v2: courier-orders-sell-dialog, courier-orders-sell-partial-dialog, courier-orders-sell-extra-cost-dialog, courier-orders-cancel-dialog, courier-orders-action-approval-pending, courier-orders-rollback-confirm, manager-orders-sell-dialog, manager-orders-cancel-dialog, manager-orders-rollback-dialog
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { TFunction } from "i18next";
import { Camera, CircleCheck, Info, Plus, User, Video, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cancelProofUpload, useProofUploadProgress } from "../../../../../entities/orders/proofUpload";
import {
  addProofFiles,
  PROOF_MAX_FILES,
  PROOF_MAX_PHOTO_MB,
  PROOF_MAX_TOTAL_MB,
  PROOF_MAX_VIDEO_MB,
  type ProofPickProblem,
} from "../../../../../shared/lib/compressProofImage";
import { cx } from "../../../../../shared/lib/cx";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../../../shared/lib/formatMoney";
import { formatPhone } from "../../../../../shared/lib/formatPhone";
import { buttonClasses, ButtonIcon, Field, IconButton, useFieldControl } from "../../../../../shared/ui/primitives";
import { getInitials, type ActionOrder, type OrderActionVariant } from "./orderActionModel";

/**
 * Buyurtma amallari oynalarining umumiy bloklari: mijoz kartasi va dalil (rasm/video) maydoni.
 * Maketlar: `courier-orders-*-dialog` (avatar, dashed quti) va `manager-orders-*-dialog`
 * (ikonkali blok); tanlangan fayllar ikkalasida ham chegarali qator.
 */

/** `.el-stat-icon` (36, `surface` fon) — menejer oynasidagi mijoz ikonkasi, dalil ikonkasi. */
const STAT_ICON = "inline-flex size-9 shrink-0 items-center justify-center rounded-[10px]";

type CustomerSummaryProps = {
  order: ActionOrder;
  variant: OrderActionVariant;
  /** Pastki qism (qaytarish oynasidagi «Holat» qatori) — o'sha `sunken` blok ichida, chiziq bilan. */
  footer?: ReactNode;
  /** Mijoz ostidagi qator (sukut: telefon · tuman). */
  meta?: ReactNode;
  /** Mijoz ostidagi qator o'rami klassi (sukut oraliq `gap-x-3`; ajratgichli qator — torroq). */
  metaClassName?: string;
  /** O'ngdagi summa ustidagi yorliq (sukut «Jami summa»; `null` — yorliqsiz). */
  amountLabel?: ReactNode | null;
};

/**
 * Mijoz kartasi: ism, telefon va tuman, o'ngda jami summa (`sunken` blok, `role="group"` «Mijoz»).
 * Kuryer — bosh harfli avatar; menejer — `User` ikonkasi, telefonda summa pastga o'raladi.
 */
export const OrderCustomerSummary = ({ order, variant, footer, meta, metaClassName, amountLabel }: CustomerSummaryProps) => {
  const { t, i18n } = useTranslation("orders");
  const name = order.customer?.name?.trim() || "—";
  const phone = order.customer?.phone_number ? formatPhone(order.customer.phone_number) : null;
  const district = order.district?.name?.trim() || null;
  const label = amountLabel === undefined ? t("sumLabel") : amountLabel;

  const subline = meta ?? (
    <>
      {phone ? <span className="whitespace-nowrap">{phone}</span> : null}
      {district ? <span className="whitespace-nowrap">{district}</span> : null}
    </>
  );

  const amount = (
    <div className={cx("flex shrink-0 flex-col gap-0.5 text-right", variant === "manager" && "ml-auto")}>
      {label != null ? <span className="text-xs text-text-muted">{label}</span> : null}
      <span className="whitespace-nowrap text-sm font-semibold text-text">
        {formatMoneyLocalized(Number(order.total_price) || 0, { language: i18n.language })}
      </span>
    </div>
  );

  const person = (
    <>
      {variant === "manager" ? (
        <span aria-hidden="true" className={cx(STAT_ICON, "bg-surface text-text-muted")}>
          <User size={18} strokeWidth={2} />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-avatar text-[13px] font-bold text-on-avatar"
        >
          {getInitials(order.customer?.name)}
        </span>
      )}
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-sm font-semibold text-text">{name}</span>
        <span className={cx("flex flex-wrap text-[13px] text-text-muted", metaClassName ?? "gap-x-3")}>{subline}</span>
      </div>
    </>
  );

  const row =
    variant === "manager" ? (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
        <div className="flex min-w-0 flex-[1_1_200px] items-center gap-3">{person}</div>
        {amount}
      </div>
    ) : (
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">{person}</div>
        {amount}
      </div>
    );

  return (
    <div role="group" aria-label={t("customer")} className="flex min-w-0 flex-col rounded-xl bg-sunken text-sm">
      {row}
      {footer ? <div className="border-t border-border px-4 py-3">{footer}</div> : null}
    </div>
  );
};

/**
 * Qo'shimcha xarajat yozilmaydigan holat — maydon o'rnida kulrang izoh: uyga yetkazish yoki market xarajatni yopgan
 * (QoYyRl6S). Sarlavha maydon nomi bilan bir xil, izoh `role="note"`.
 */
export const ExtraCostUnavailableNote = ({ label, children }: { label: string; children: ReactNode }) => {
  const labelId = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span id={labelId} className="text-[13px] font-semibold text-text">
        {label}
      </span>
      <div
        role="note"
        aria-labelledby={labelId}
        className="flex items-start gap-2 rounded-xl bg-sunken px-3 py-2.5 text-[13px] text-text-muted"
      >
        <Info size={16} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden="true" />
        <p className="min-w-0">{children}</p>
      </div>
    </div>
  );
};

type ProofFieldProps = {
  variant: OrderActionVariant;
  files: readonly File[];
  required: boolean;
  /** Amal ketmoqda: ro'yxat o'zgarmaydi, yuklanayotgan faylni faqat to'xtatish mumkin. */
  busy?: boolean;
  /** Izoh (majburiylik sababi) — `Field hint`. */
  hint?: ReactNode;
  error?: ReactNode;
  onFilesChange: (files: File[]) => void;
};

const FOCUS_RING = "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-action";

/**
 * Dalil maydoni — «Rasm yoki video» (`Field`, yorliq `span`: boshqaruv yashirin `input[type=file]`), 5 tagacha fayl.
 * Bo'sh — punktir quti «Rasm/video yuklash · Tanlash». Tanlangan — fayllar ro'yxati (har birida olib tashlash,
 * yuborishda yuklanish foizi va to'xtatish) va «Yana qo'shish». Chegaraga sig'magan fayl sababi maydonning o'zida.
 */
export const ProofField = ({
  variant,
  files,
  required,
  busy = false,
  hint,
  error,
  onFilesChange,
}: ProofFieldProps) => {
  const { t } = useTranslation("orders");
  const inputId = useId();
  const [problem, setProblem] = useState<ProofPickProblem | null>(null);

  const addFiles = (picked: File[]) => {
    const next = addProofFiles(files, picked);
    setProblem(next.problem);
    onFilesChange(next.files);
  };
  const removeFile = (file: File) => {
    setProblem(null);
    onFilesChange(files.filter((item) => item !== file));
  };

  const shownError = problem ? problemText(problem, t) : error;
  const empty = files.length === 0;

  return (
    <Field
      label={t("mediaProof")}
      labelAs="span"
      required={required}
      optional={!required}
      hint={hint}
      error={shownError}
    >
      <FieldBox>
        {({ labelId, describedBy }) => (
          <div className="flex min-w-0 flex-col gap-2">
            {empty ? null : (
              <ul aria-label={t("mediaProofListLabel")} className="m-0 flex list-none flex-col gap-2 p-0">
                {files.map((file) => (
                  <ProofFileRow
                    key={`${file.name}-${file.size}-${file.lastModified}`}
                    file={file}
                    busy={busy}
                    onRemove={() => removeFile(file)}
                  />
                ))}
              </ul>
            )}
            {files.length < PROOF_MAX_FILES && !(busy && !empty) ? (
              <label
                className={cx(
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-dashed bg-sunken",
                  FOCUS_RING,
                  empty ? "p-3" : "px-3 py-1.5",
                  shownError ? "border-danger" : "border-border-strong",
                )}
              >
                {empty ? (
                  <span aria-hidden="true" className={cx(STAT_ICON, "bg-surface text-text-muted")}>
                    <ButtonIcon icon={Camera} px={18} />
                  </span>
                ) : (
                  <span aria-hidden="true" className="inline-flex w-9 shrink-0 justify-center text-text-muted">
                    <ButtonIcon icon={Plus} px={18} />
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={cx("text-sm font-semibold text-text", empty && "truncate")}>
                    {/* Maketlar: kuryer «Rasm/video yuklash», menejer «Rasm yoki video yuklash». */}
                    {empty ? t(variant === "manager" ? "mediaProofUploadFull" : "mediaProofUpload") : t("mediaProofAddMore")}
                  </span>
                  {empty ? (
                    <span className="text-xs text-text-muted">
                      {t("mediaProofHint", {
                        photo: PROOF_MAX_PHOTO_MB,
                        video: PROOF_MAX_VIDEO_MB,
                        files: PROOF_MAX_FILES,
                      })}
                    </span>
                  ) : null}
                </span>
                {empty ? (
                  <span aria-hidden="true" className={buttonClasses({ variant: "secondary", size: "sm" })}>
                    {t("mediaProofChoose")}
                  </span>
                ) : (
                  <span className="shrink-0 text-xs text-text-muted">
                    {files.length} / {PROOF_MAX_FILES}
                  </span>
                )}
                <input
                  id={inputId}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  disabled={busy}
                  className="sr-only"
                  aria-labelledby={labelId}
                  aria-describedby={describedBy}
                  aria-required={(required && empty) || undefined}
                  aria-invalid={shownError ? true : undefined}
                  onChange={(event) => {
                    addFiles(Array.from(event.target.files ?? []));
                    // Bir xil faylni qayta tanlash ham `change` bersin (olib tashlangandan keyin).
                    event.target.value = "";
                  }}
                />
              </label>
            ) : null}
          </div>
        )}
      </FieldBox>
    </Field>
  );
};

const problemText = (problem: ProofPickProblem, t: TFunction<"orders">) => {
  if (problem.kind === "fileSize") return t("mediaProofTooLarge", { size: problem.limitMb });
  if (problem.kind === "count") return t("mediaProofTooMany", { max: PROOF_MAX_FILES });
  return t("mediaProofTotalTooLarge", { size: PROOF_MAX_TOTAL_MB });
};

/** Bitta tanlangan fayl: nom, hajm, tur; yuborishda — foiz, to'xtatish, so'ng «Yuklandi». */
const ProofFileRow = ({ file, busy, onRemove }: { file: File; busy: boolean; onRemove: () => void }) => {
  const { t, i18n } = useTranslation("orders");
  const percent = useProofUploadProgress(file);
  const uploading = percent !== null && percent < 100;
  const rowRef = useRef<HTMLLIElement>(null);
  // Telefonda ro'yxat oynaning pastida: surilmasa kuryer foizni ko'rmay, ilova qotdi deb o'ylaydi.
  useEffect(() => {
    if (uploading) rowRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [uploading]);
  const isVideo = file.type.startsWith("video/");
  const size = formatNumberLocalized(Math.max(0.1, file.size / (1024 * 1024)), { language: i18n.language, fractionDigits: 1 });

  return (
    <li ref={rowRef} className="flex flex-col gap-2 rounded-xl border border-border-strong bg-input px-3 py-2">
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden="true"
          className={cx(STAT_ICON, percent === 100 ? "bg-success-soft text-success-fg" : "bg-sunken text-text-muted")}
        >
          <ButtonIcon icon={percent === 100 ? CircleCheck : isVideo ? Video : Camera} px={18} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-semibold text-text">{file.name}</span>
          <span className="text-xs text-text-muted">
            {uploading
              ? t("mediaProofUploading", { percent })
              : [`${size} MB`, t(isVideo ? "mediaProofKindVideo" : "mediaProofKindImage"), percent === 100 && t("mediaProofUploaded")]
                  .filter(Boolean)
                  .join(" · ")}
          </span>
        </span>
        {uploading ? (
          <IconButton size="sm" icon={X} label={t("mediaProofStop", { name: file.name })} onClick={() => cancelProofUpload(file)} />
        ) : (
          <IconButton size="sm" icon={X} label={t("mediaProofRemove", { name: file.name })} disabled={busy} onClick={onRemove} />
        )}
      </div>
      {uploading ? (
        <div
          role="progressbar"
          aria-label={file.name}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 overflow-hidden rounded-full bg-sunken"
        >
          <span className="block h-full rounded-full bg-action" style={{ width: `${percent}%` }} />
        </div>
      ) : null}
    </li>
  );
};

/** `Field` kontekstidan yorliq va izoh `id` lari (yashirin fayl maydoni `Field` ichida, lekin `TextInput` emas). */
const FieldBox = ({
  children,
}: {
  children: (ids: { labelId: string | undefined; describedBy: string | undefined }) => ReactNode;
}) => {
  const control = useFieldControl();
  return <>{children({ labelId: control.labelId, describedBy: control["aria-describedby"] })}</>;
};
