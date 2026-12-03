// dizayn-v2: superadmin-integrations-site-new, admin-integrations-site-new
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { getIntegrationErrorMessage, useCreateIntegration, type Integration } from "../../../entities/integrations";
import { notify } from "../../../shared/lib/notify";
import { PageHeader } from "../../../shared/ui/primitives";
import { buildSiteCreatePayload, emptySiteForm, type SiteFormState } from "./siteConfig";
import { SITES_PATH, sitePath } from "./siteLinks";
import { SiteForm } from "./SiteForm";
import { SiteTestDialog } from "./SiteTestDialog";

/**
 * SAYT ULASH — `/integrations/sites/new` (maket `*-integrations-site-new`).
 *
 * «Tekshirish va saqlash»: sayt saqlanadi (sinov so'rovlari saqlangan ulanish bilan ishlaydi), so'ng tekshiruv oynasi
 * ochiladi (`*-integrations-site-test`). Status yo'li ishlamasa — oyna status yuborishni o'chirib saqlaydi.
 * «Formaga qaytish» — endi tahrir (sayt sahifasining «Sozlamalar» tabi), aks holda ikkinchi marta yaratilardi.
 */

/** Javob qobig'i: `{ statusCode, message, data: integration }`. */
const createdOf = (raw: unknown, payload: SiteFormState): Integration | null => {
  const data = (raw as { data?: unknown } | null)?.data as Partial<Integration> | undefined;
  if (!data || data.id === undefined || data.id === null) return null;
  return { ...(data as Integration), name: data.name ?? payload.name, slug: data.slug ?? payload.slug };
};

const SiteCreatePage = () => {
  const { t } = useTranslation("integrations");
  const navigate = useNavigate();
  const create = useCreateIntegration();
  const [created, setCreated] = useState<Integration | null>(null);

  const onSubmit = (state: SiteFormState) => {
    create.mutate(buildSiteCreatePayload(state), {
      onSuccess: (raw) => {
        const site = createdOf(raw, state);
        if (site) setCreated(site);
        else navigate(SITES_PATH);
      },
      onError: (error) => notify.error(t("sites.form.saveError"), { description: getIntegrationErrorMessage(error) || undefined }),
    });
  };

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        back={SITES_PATH}
        backLabel={t("sites.form.back")}
        title={t("sites.form.createTitle")}
        description={t("sites.form.createSub")}
      />
      <SiteForm
        mode="create"
        initial={emptySiteForm()}
        pending={create.isPending || Boolean(created)}
        submitLabel={t("sites.form.submitCreate")}
        onSubmit={onSubmit}
        onCancel={() => navigate(SITES_PATH)}
      />
      {created ? (
        <SiteTestDialog
          open
          site={created}
          mode="create"
          onClose={() => navigate(sitePath(created.id))}
          onBack={() => navigate(sitePath(created.id, "settings"), { replace: true })}
          onDone={() => navigate(sitePath(created.id), { replace: true })}
        />
      ) : null}
    </div>
  );
};

export default SiteCreatePage;
