// dizayn-v2: superadmin-integrations-crm-1, superadmin-integrations-crm-2, superadmin-integrations-crm-3, superadmin-integrations-crm-4, admin-integrations-crm-1, admin-integrations-crm-2, admin-integrations-crm-3, admin-integrations-crm-4
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "../../../shared/lib/useSearchParams";
import { useGetIntegrationById } from "../../../entities/integrations";
import type { CrmIntegration, CrmProvider } from "../../../entities/integrations/crm";
import { Card, ErrorState, PageHeader, Skeleton, SkeletonLines } from "../../../shared/ui/primitives";
import { connectionPath } from "../connectionMeta";
import { CRM_TAB_PATH, crmPath, crmSetupPath, isCrmProvider, type CrmStep } from "./crmLinks";
import { resumeStep } from "./crmModel";
import { CrmSteps } from "./CrmSteps";
import { CrmStepConnect } from "./CrmStepConnect";
import { CrmStepPipeline } from "./CrmStepPipeline";
import { CrmStepFields } from "./CrmStepFields";
import { CrmStepResult } from "./CrmStepResult";

/**
 * CRM ULASH USTASI (maketlar `*-integrations-crm-1..4`): `/integrations/crm/new?provider=amocrm|bitrix24` (1-qadam,
 * yozuvsiz) va `/integrations/crm/:crmId/setup?step=1..4` (davom ettirish va sozlamalarni qayta ochish).
 *
 * 1-qadamda kalit tekshirilgach yozuv `is_active:false` bilan yaratiladi — keyingi qadamlar shu yozuvning PATCH'i.
 * Usta yarim yo'lda yopilsa yozuv «CRM» tabida «Sozlash tugallanmagan» bo'lib turadi. URL'dagi qadam hali ochilmagan
 * bo'lsa (masalan voronka tanlanmagan, `?step=4`) — davom ettiriladigan qadamga tushiriladi (`resumeStep`).
 * Qadamlar almashinuvi tarixga yozilmaydi (`replace`): «Orqaga» — CRM tabiga.
 */
const STEP_VALUES: readonly CrmStep[] = [1, 2, 3, 4];

const CrmWizardPage = () => {
  const { t } = useTranslation("integrations");
  const navigate = useNavigate();
  const { crmId } = useParams<{ crmId: string }>();
  const [params] = useSearchParams();
  const query = useGetIntegrationById(crmId, { silentError: true });
  const integration = (query.data?.data ?? null) as CrmIntegration | null;
  const cfg = integration?.crm_config ?? null;
  const queryProvider = params.get("provider");
  const provider: CrmProvider | null = cfg?.provider ?? (isCrmProvider(queryProvider) ? queryProvider : null);

  const header = (
    <PageHeader
      back={CRM_TAB_PATH}
      backLabel={t("crm.wizard.backToTab")}
      title={provider ? t(`crm.wizard.title.${provider}`) : <Skeleton shape="block" width={180} height={28} />}
      description={integration?.name}
    />
  );

  if (!crmId) {
    if (!provider) return <Navigate replace to={CRM_TAB_PATH} />;
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        {header}
        <CrmSteps current={1} />
        <CrmStepConnect
          provider={provider}
          integration={null}
          onBack={() => navigate(CRM_TAB_PATH)}
          onDone={(id) => navigate(crmSetupPath(id, 2), { replace: true })}
        />
      </div>
    );
  }

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        {header}
        <Card>
          <SkeletonLines lines={5} />
        </Card>
      </div>
    );
  }

  if (!integration) {
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        {header}
        <Card padding="none">
          <ErrorState error={query.error} title={t("crm.wizard.loadError")} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        </Card>
      </div>
    );
  }

  // Eski «Boshqa CRM» (ulagichsiz) yozuvi — umumiy ulanish sahifasida.
  if (!cfg || !provider) return <Navigate replace to={connectionPath(`integration:${integration.id}`)} />;

  const reachable = resumeStep(cfg);
  const asked = Number(params.get("step"));
  const step: CrmStep = STEP_VALUES.includes(asked as CrmStep) ? (Math.min(asked, reachable) as CrmStep) : reachable;
  const go = (next: CrmStep) => navigate(crmSetupPath(integration.id, next), { replace: true });
  const props = { provider, integration };

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      {header}
      <CrmSteps current={step} />
      {step === 1 ? (
        <CrmStepConnect {...props} onBack={() => navigate(CRM_TAB_PATH)} onDone={() => go(2)} />
      ) : step === 2 ? (
        <CrmStepPipeline {...props} onBack={() => go(1)} onDone={() => go(3)} />
      ) : step === 3 ? (
        <CrmStepFields {...props} onBack={() => go(2)} onDone={() => go(4)} />
      ) : (
        <CrmStepResult {...props} onBack={() => go(3)} onDone={() => navigate(crmPath(integration.id), { replace: true })} />
      )}
    </div>
  );
};

export default CrmWizardPage;
