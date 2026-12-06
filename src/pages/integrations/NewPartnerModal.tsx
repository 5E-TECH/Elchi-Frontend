// dizayn-v2: superadmin-integrations-partner-new, admin-integrations-partner-new, superadmin-integrations-new-partner-dialog, admin-integrations-new-partner-dialog
import { useState, type FormEvent } from "react";
import { Handshake, KeyRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import { usePartnerActions, type CreatePartnerDto, type PartnerKind } from "../../entities/partners";
import { notify } from "../../shared/lib/notify";
import { Button, Dialog, Field, SegmentedControl, TextInput } from "../../shared/ui/primitives";
import { CopyValue, InlineAlert, TagsInput } from "./ui";

/**
 * HAMKOR QO'SHISH (maket `*-integrations-partner-new`, telefonda pastki varaqa): Hamkor API hamkori — yetkazish xizmati
 * («Biz yetkazamiz») yoki marketplace («Marketplace'lar»). Tur tabdan oldindan tanlanadi.
 *
 * Maxfiy kalit (webhook imzosi) endi operator o'ylab yozmaydi: backend o'zi yaratadi (`whsec_…`) va javobda BIR MARTA
 * qaytaradi (`webhook_secret_generated`). Oqim ikki qadamli: (1) forma; (2) API kalit + maxfiy kalit — nusxa olish.
 * Operator «Kalitni ko'chirib oldim» belgilamaguncha oyna yopilmaydi; ikkalasi ham faqat shu oyna holatida yashaydi.
 *
 * Maketdagi «Hamkor API hujjati» va Postman havolalari chizilmadi — ochiq manzil yo'q (backend `docs/public` faylda).
 */
interface Props {
  open: boolean;
  /** Qaysi tabdan ochildi — tur oldindan tanlanadi. */
  kind?: PartnerKind;
  onClose: () => void;
  /** Yaratilgandan keyin ro'yxatni yangilash. */
  onCreated: () => void;
}

type Step = "form" | "reveal";

const isUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

const NewPartnerModal = ({ open, kind: initialKind = "delivery_service", onClose, onCreated }: Props) => {
  const { t } = useTranslation("integrations");
  const { createPartner } = usePartnerActions();

  const [step, setStep] = useState<Step>("form");
  const [kind, setKind] = useState<PartnerKind>(initialKind);
  const [name, setName] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [ips, setIps] = useState<string[]>([]);
  /** Tab almashsa (oyna yopiq) — tur yangi tabga moslanadi. */
  const [kindFrom, setKindFrom] = useState(initialKind);
  if (initialKind !== kindFrom) {
    setKindFrom(initialKind);
    setKind(initialKind);
  }
  const [touched, setTouched] = useState(false);
  const [createdName, setCreatedName] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [secretShown, setSecretShown] = useState("");
  const [copied, setCopied] = useState(false);

  const urlSet = Boolean(webhookUrl.trim());
  const nameError = touched && !name.trim() ? t("npNameReq") : undefined;
  /** Maket: manzil majburiy — usiz status hamkorga qaytmaydi. */
  const urlError = !touched
    ? undefined
    : !urlSet
      ? t("partners.new.urlRequired")
      : !isUrl(webhookUrl.trim())
        ? t("npWebhookUrlInvalid")
        : undefined;

  const reset = () => {
    setStep("form");
    setKind(initialKind);
    setName("");
    setWebhookUrl("");
    setIps([]);
    setTouched(false);
    setCreatedName("");
    setApiKey("");
    setSecretShown("");
    setCopied(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    setTouched(true);
    if (!name.trim() || !urlSet || !isUrl(webhookUrl.trim())) return;
    if (createPartner.isPending) return;
    // `webhook_secret` yuborilmaydi — backend o'zi yaratadi va javobda bir marta qaytaradi.
    const dto: CreatePartnerDto = {
      name: name.trim(),
      kind,
      webhook_url: webhookUrl.trim(),
      ...(ips.length ? { ip_allowlist: ips } : {}),
    };
    try {
      const res = await createPartner.mutateAsync(dto);
      // Kalit va sekret mutatsiya keshida qolmasin (`gcTime: 0`): endi ular faqat shu oyna holatida.
      createPartner.reset();
      if (!res.api_key) {
        notify.error(t("npKeyMissing"));
        return;
      }
      setCreatedName(dto.name);
      setApiKey(res.api_key);
      setSecretShown(res.webhook_secret ?? "");
      setStep("reveal");
      onCreated();
    } catch (err) {
      const e = err as { response?: { data?: { message?: string | string[] } } };
      const msg = e.response?.data?.message;
      notify.error(Array.isArray(msg) ? msg.join("; ") : (msg ?? t("npCreateError")));
    }
  };

  if (step === "reveal") {
    return (
      <Dialog
        open={open}
        /* Kalit ko'chirilmasdan yopilmasin: Esc, fon va × faqat belgidan keyin. */
        onClose={() => (copied ? close() : undefined)}
        closable={copied}
        dismissible={copied}
        closeOnOverlay={false}
        title={t("npKeyRevealTitle")}
        description={t("console.npCreated", { name: createdName })}
        icon={KeyRound}
        iconTone="warning"
        size="lg"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-text-muted max-md:hidden">{copied ? null : t("console.npCloseHint")}</span>
            <Button disabled={!copied} onClick={close}>
              {t("npDone")}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <InlineAlert tone="warning" title={t("npKeyRevealWarn")}>
            {t(secretShown ? "partners.new.revealWarnBoth" : "npKeyRevealWarnDesc")}
          </InlineAlert>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-text">{t("npKeyLabel")}</span>
            <CopyValue value={apiKey} label={t("console.copyShort")} onCopied={() => setCopied(true)} />
          </div>
          {secretShown ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-text">{t("partners.new.secretLabel")}</span>
              <CopyValue value={secretShown} label={t("console.copyShort")} />
              <span className="text-xs text-text-muted">{t("partners.new.secretRevealHint")}</span>
            </div>
          ) : null}
          <p className="text-[13px] leading-[18px] text-text-muted">{t("partners.new.docsNote")}</p>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-text">
            <input
              type="checkbox"
              className="size-[18px] accent-action"
              checked={copied}
              onChange={(e) => setCopied(e.target.checked)}
            />
            {t("npKeyCopiedConfirm")}
          </label>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      busy={createPartner.isPending}
      title={t(kind === "marketplace" ? "partners.new.titleMarketplace" : "partners.new.title")}
      description={t("partners.new.desc")}
      icon={Handshake}
      size="lg"
      onSubmit={(event) => void submit(event)}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={createPartner.isPending}>
            {t("npCancel")}
          </Button>
          <Button type="submit" loading={createPartner.isPending}>
            {t("npCreate")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t("partners.new.kind")} labelAs="span" hint={t("partners.new.kindHint")}>
          <SegmentedControl
            ariaLabel={t("partners.new.kind")}
            value={kind}
            onValueChange={setKind}
            options={[
              { value: "delivery_service", label: t("partners.kind.delivery_service") },
              { value: "marketplace", label: t("partners.kind.marketplace") },
            ]}
          />
        </Field>
        <Field label={t("npName")} required error={nameError}>
          <TextInput value={name} onValueChange={setName} placeholder="Beepost" maxLength={100} />
        </Field>
        <Field label={t("npWebhookUrl")} required hint={t("partners.new.urlHint")} error={urlError}>
          <TextInput
            type="url"
            inputMode="url"
            value={webhookUrl}
            onValueChange={setWebhookUrl}
            placeholder="https://api.beepost.uz/elchi/webhook"
            className="font-mono"
          />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-text">{t("partners.new.secretLabel")}</span>
          <p className="flex items-center gap-2.5 rounded-[10px] border border-border bg-sunken px-3 py-2.5 text-[13px] text-text">
            <KeyRound size={16} aria-hidden="true" className="flex-none text-text-muted" />
            {t("partners.new.secretAuto")}
          </p>
          <span className="text-xs text-text-muted">{t("partners.new.secretHint")}</span>
        </div>
        <Field label={t("npIpAllowlist")} hint={t("npIpAllowlistHint")}>
          <TagsInput
            value={ips}
            onChange={setIps}
            placeholder={t("npIpAllowlistPh")}
            listLabel={t("console.ipListLabel")}
            removeLabel={(ip) => t("console.npIpRemove", { ip })}
          />
        </Field>
        <InlineAlert tone="info">{t("partners.new.revealNote")}</InlineAlert>
      </div>
    </Dialog>
  );
};

export default NewPartnerModal;
