// dizayn-v2: (maket yo'q) superadmin-integrations-carrier1-key
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy, KeyRound } from "lucide-react";
import { copyToClipboard } from "../../../shared/lib/clipboard";
import { notify } from "../../../shared/lib/notify";
import { Button, Dialog, Field, TextInput } from "../../../shared/ui/primitives";
import { CopyValue, InlineAlert } from "../ui";
import { useLeaveGuard } from "../carrier/carrierHooks";

/**
 * WEBHOOK MAXFIY KALITI — BIR MARTA ko'rsatiladi (2-xil yetkazuvchi yaratilgach va «Maxfiy kalitni yangilash» dan
 * keyin). Maket yo'q — eng yaqini `*-integrations-carrier1-key` (bir martalik kalit oynasi): kompaniya kabinetidagi
 * «Webhook» bo'limiga kiritiladigan ikki narsa — bizning manzil va maxfiy kalit (imzo). «Nusxaladim» belgilanmaguncha
 * oyna yopilmaydi, sahifadan chiqish so'raladi (`useLeaveGuard`).
 *
 * Sekret faqat shu oynaning prop'ida: chaqiruvchi uni o'z holatida ushlaydi va `onClose` da o'chiradi (kesh, URL,
 * `localStorage` ga yozilmaydi).
 */
export type WebhookSecretReveal = {
  variant: "created" | "rotated";
  name: string;
  secret: string | null;
  url: string | null;
  /** Rotatsiyada eski kalit shuncha soat ishlaydi (kompaniya kabinetida almashtirib ulguradi). */
  previousValidHours?: number;
};

export const WebhookSecretDialog = ({ reveal, onClose }: { reveal: WebhookSecretReveal | null; onClose: () => void }) => {
  const { t } = useTranslation("integrations");
  const hintId = useId();
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState<string | null>(reveal?.secret ?? null);
  if (reveal && (reveal.secret ?? "") !== (shown ?? "")) {
    setShown(reveal.secret);
    setSaved(false);
    setCopied(false);
  }
  const open = reveal !== null;
  // Sekret yo'q (javobda kelmadi) — tasdiq shart emas: yo'qotiladigan narsa yo'q.
  const needsAck = Boolean(reveal?.secret);
  useLeaveGuard(open && needsAck && !saved);
  const canClose = !needsAck || saved;

  const close = () => {
    if (!canClose) return;
    onClose();
  };

  const copy = () => {
    if (!reveal?.secret) return;
    void copyToClipboard(reveal.secret).then((ok) => {
      if (ok) setCopied(true);
      else notify.error(t("console.copyFailed"));
    });
  };

  const created = reveal?.variant !== "rotated";

  return (
    <Dialog
      open={open}
      onClose={close}
      closable={false}
      dismissible={canClose}
      closeOnOverlay={false}
      title={t(created ? "carrier2.secret.titleCreated" : "carrier2.secret.titleRotated", { name: reveal?.name ?? "" })}
      description={t("carrier2.secret.desc")}
      icon={KeyRound}
      iconTone="warning"
      iconShape="circle"
      size="lg"
      footer={
        <Button disabled={!canClose} onClick={close}>
          {t("carrier2.secret.done")}
        </Button>
      }
    >
      {reveal ? (
        <div className="flex flex-col gap-4">
          {created ? (
            <InlineAlert tone="warning" role="alert" title={t("carrier2.secret.warnTitle")}>
              {t("carrier2.secret.warnText")}
            </InlineAlert>
          ) : (
            <InlineAlert tone="warning" title={t("carrier2.secret.rotatedTitle")}>
              {t("carrier2.secret.rotatedText", { hours: reveal.previousValidHours ?? 24 })}
            </InlineAlert>
          )}
          <Field label={t("carrier2.secret.urlLabel")} labelAs="span">
            {reveal.url ? (
              <CopyValue value={reveal.url} />
            ) : (
              <span className="text-[13px] text-text-muted">{t("carrier2.secret.urlMissing")}</span>
            )}
          </Field>
          {reveal.secret ? (
            <Field label={t("carrier2.secret.secretLabel")} readOnly>
              <TextInput
                readOnly
                value={reveal.secret}
                spellCheck={false}
                autoComplete="off"
                aria-describedby={hintId}
                inputClassName="font-mono md:text-[13px]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span id={hintId} className="text-xs text-text-muted">
                  {t("carrier2.secret.secretHint")}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={copied ? Check : Copy}
                  onClick={copy}
                  className={copied ? "text-success-fg max-md:min-h-11" : "max-md:min-h-11"}
                >
                  {t(copied ? "carrier2.secret.copied" : "carrier2.secret.copy")}
                </Button>
              </div>
              <span className="sr-only" role="status">
                {copied ? t("carrier2.secret.copied") : ""}
              </span>
            </Field>
          ) : (
            <InlineAlert tone="neutral">{t("carrier2.secret.noSecret")}</InlineAlert>
          )}
          <p className="text-[13px] leading-[18px] text-text-muted">{t("carrier2.secret.where")}</p>
          {needsAck ? (
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-border-strong px-3.5 py-3 text-sm text-text">
              <input
                type="checkbox"
                className="size-[18px] accent-action"
                checked={saved}
                onChange={(event) => setSaved(event.target.checked)}
              />
              {t("carrier2.secret.confirm")}
            </label>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
};

export default WebhookSecretDialog;
