// dizayn-v2: (maket yo'q) superadmin-integrations-site-test
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Copy, PackageCheck, RefreshCw } from "lucide-react";
import type { DispatchTestResult } from "../../../entities/integrations/dispatch";
import { copyToClipboard } from "../../../shared/lib/clipboard";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import { Button, Dialog, IconButton, Spinner } from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import { CodeBlock } from "../sites/siteUi";

/**
 * «SINOV POSILKASI» NATIJASI (maket `*-carrier2-new` mk 6 — «Sinov rejimida bitta posilka yuborib, javobni va kuzatuv
 * raqamini ko'rsatadi»; oynaning o'z maketi yo'q, eng yaqini `*-integrations-site-test`).
 *
 *  - yuborilmoqda — spinner (oyna yopilmaydi: kompaniya sinov serveri 30 s gacha javob berishi mumkin);
 *  - qabul qildi (`ok: true`) — kuzatuv raqami (nusxalash), ularning ID'si va statusi, HTTP kodi;
 *  - rad etdi (`ok: false`, 200) — kompaniya xatosi va HTTP kodi;
 *  - yuborilmadi (400 — sinov rejimi o'chiq, sinov manzili asosiysi bilan bir xil, jo'natuvchi SOATO yo'q …) —
 *    backend'ning o'zbekcha matni.
 * Har natijada (yuborilgan bo'lsa) yuborilgan so'rov va javob parchasi (sirsiz) — kod blokida.
 */

export type DispatchTestState =
  | { kind: "pending" }
  | { kind: "done"; result: DispatchTestResult }
  | { kind: "error"; message: string };

const pretty = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return value;
    }
  }
  return JSON.stringify(value, null, 2);
};

const Kv = ({ rows }: { rows: Array<{ label: ReactNode; value: ReactNode }> }) => (
  <dl className="grid grid-cols-[minmax(120px,40%)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
    {rows.map((row, index) => (
      <div key={index} className="contents">
        <dt className="text-text-muted">{row.label}</dt>
        <dd className="min-w-0 font-semibold text-text [overflow-wrap:anywhere]">{row.value}</dd>
      </div>
    ))}
  </dl>
);

export const DispatchTestDialog = ({
  state,
  name,
  onClose,
  onRetry,
}: {
  /** `null` — oyna yopiq. */
  state: DispatchTestState | null;
  name: string;
  onClose: () => void;
  onRetry: () => void;
}) => {
  const { t, i18n } = useTranslation("integrations");
  const pending = state?.kind === "pending";

  const copyTracking = (value: string) => {
    void copyToClipboard(value).then((ok) => {
      if (ok) notify.success(t("carrier2.test.trackingCopied"));
      else notify.error(t("console.copyFailed"));
    });
  };

  const body = (): ReactNode => {
    if (!state || state.kind === "pending") {
      return (
        <p role="status" className="flex items-center gap-3 py-6 text-[13px] text-text-muted">
          <Spinner size="sm" />
          {t("carrier2.test.pending")}
        </p>
      );
    }
    if (state.kind === "error") {
      return (
        <InlineAlert tone="danger" title={t("carrier2.test.notSentTitle")}>
          {state.message || t("carrier2.test.notSentFallback")}
        </InlineAlert>
      );
    }
    const r = state.result;
    const http = r.http_status === null ? t("carrier2.test.noAnswer") : formatNumberLocalized(r.http_status, { language: i18n.language });
    return (
      <div className="flex flex-col gap-4">
        {r.ok ? (
          <InlineAlert tone="success" title={t("carrier2.test.okTitle", { name })}>
            {t("carrier2.test.okText")}
          </InlineAlert>
        ) : (
          <InlineAlert tone="danger" title={t("carrier2.test.failTitle", { name })}>
            {r.error ?? t("carrier2.test.failFallback")}
          </InlineAlert>
        )}
        <Kv
          rows={[
            ...(r.ok
              ? [
                  {
                    label: t("carrier2.test.tracking"),
                    value: r.tracking_number ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="font-mono">{r.tracking_number}</span>
                        <IconButton
                          icon={Copy}
                          size="sm"
                          variant="ghost"
                          label={t("carrier2.test.copyTracking")}
                          onClick={() => copyTracking(r.tracking_number as string)}
                        />
                      </span>
                    ) : (
                      "—"
                    ),
                  },
                  { label: t("carrier2.test.externalRef"), value: r.external_ref ? <span className="font-mono">{r.external_ref}</span> : "—" },
                  { label: t("carrier2.test.providerStatus"), value: r.provider_status ? <span className="font-mono">{r.provider_status}</span> : "—" },
                ]
              : []),
            { label: t("carrier2.test.http"), value: http },
          ]}
        />
        {r.request ? (
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-text">{t("carrier2.test.request")}</span>
            <CodeBlock aria-label={t("carrier2.test.request")}>
              {`${r.request.method} ${r.request.url}`}
              {r.request.body !== null && r.request.body !== undefined ? `\n\n${pretty(r.request.body)}` : ""}
            </CodeBlock>
          </div>
        ) : null}
        {r.response_excerpt ? (
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-text">{t("carrier2.test.response")}</span>
            <CodeBlock aria-label={t("carrier2.test.response")}>{pretty(r.response_excerpt)}</CodeBlock>
          </div>
        ) : null}
        <p className="text-xs leading-4 text-text-muted">{t("carrier2.test.note")}</p>
      </div>
    );
  };

  return (
    <Dialog
      open={state !== null}
      onClose={onClose}
      busy={pending}
      size="lg"
      icon={PackageCheck}
      title={t("carrier2.test.title")}
      description={t("carrier2.test.desc", { name })}
      initialFocus="panel"
      footer={
        <>
          <Button variant="secondary" leftIcon={RefreshCw} onClick={onRetry} disabled={pending}>
            {t("carrier2.test.again")}
          </Button>
          <Button onClick={onClose} disabled={pending}>
            {t("carrier2.test.close")}
          </Button>
        </>
      }
    >
      {body()}
    </Dialog>
  );
};

export default DispatchTestDialog;
