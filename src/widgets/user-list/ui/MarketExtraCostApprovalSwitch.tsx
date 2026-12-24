// dizayn-v2: (maket yo'q) superadmin-users-list, admin-users-list
import { useTranslation } from "react-i18next";
import type { User } from "../../../entities/user/types/user";
import { cx } from "../../../shared/lib/cx";
import { Pressable, Spinner } from "../../../shared/ui/primitives";

/** Market qo'shimcha xarajatni market tasdig'i bilan oladimi (sukut — ha; maydon kelmasa ham). */
export const marketRequiresExtraCostApproval = (user: Pick<User, "extra_cost_requires_approval">): boolean =>
  user.extra_cost_requires_approval !== false;

/** Market qo'shimcha xarajatni umuman yopgan (`extra_cost_enabled: false`) — tasdiq sozlamasi ahamiyatsiz. */
export const marketExtraCostClosed = (user: Pick<User, "extra_cost_enabled">): boolean =>
  user.extra_cost_enabled === false;

type MarketExtraCostApprovalSwitchProps = {
  user: User;
  /** So'rov ketmoqda — kalit band (spinner), qayta bosib bo'lmaydi. */
  pending: boolean;
  onToggle: (user: User) => void;
  /** `table` — jadval katagi (kalit + holat nomi), `card` — telefon kartasidagi qator (yorliq chapda, kalit o'ngda). */
  layout: "table" | "card";
};

/**
 * «XARAJAT TASDIG'I» — foydalanuvchilar ro'yxatidagi «Marketlar» tabi (ega 2026-12-17: «UNi ID dan turib xohagan
 * marketlarimni o'chirib chiqishim mumkin bo'lsin!»). Yoqiq — «Tasdiq bilan» (xarajat market tasdiqlagach yoziladi),
 * o'chiq — «Tasdiqsiz» (darhol yoziladi, market faqat xabar oladi). Sozlama tafsilot sahifasidagi «Market tasdig'i»
 * bilan bir xil (`PATCH /admin/markets/:id { extra_cost_requires_approval }`, kim o'zgartirgani faollik tarixida).
 *
 * Maket yo'q — eng yaqini `market-operators-list` dagi «Ombordagi qoldiqni ko'radi» kaliti (`WarehouseAccessSwitch`):
 * `.el-switch`, `role="switch"`, bosish maydoni 44 px. OPTIMISTIK EMAS: tasdiq oynasi va server javobigacha kalit
 * eski holatda turadi. Market xarajatni yopgan bo'lsa — kalit o'rnida «Xarajat yopiq» (tafsilotdagidek o'chiq).
 */
export const MarketExtraCostApprovalSwitch = ({ user, pending, onToggle, layout }: MarketExtraCostApprovalSwitchProps) => {
  const { t } = useTranslation("users");
  const checked = marketRequiresExtraCostApproval(user);
  const stateLabel = t(checked ? "extraCostApproval.required" : "extraCostApproval.not_required");

  // Xarajat yopiq yoki uni Pochta qoplaydi — market tasdig'i ahamiyatsiz, kalit o'rnida holat nomi.
  if (marketExtraCostClosed(user) || user.extra_cost_paid_by_post === true) {
    const closed = (
      <span className="text-[13px] text-text-muted">
        {t(marketExtraCostClosed(user) ? "extraCostApproval.disabled" : "extraCostApproval.paid_by_post")}
      </span>
    );
    return layout === "card" ? (
      <div className="flex min-w-0 items-center justify-between gap-3 rounded-[10px] bg-sunken px-3 py-2.5">
        <span className="min-w-0 text-[13px] text-text">{t("extraCostApproval.column")}</span>
        {closed}
      </div>
    ) : (
      closed
    );
  }

  const control = (
    <Pressable
      role="switch"
      aria-checked={checked}
      aria-label={t("extraCostApproval.switchLabel", { name: user.name })}
      aria-busy={pending || undefined}
      disabled={pending}
      onClick={() => onToggle(user)}
      data-testid={`extra-cost-approval-switch-${user.id}`}
      className="group relative inline-flex h-11 w-12 shrink-0 items-center justify-center disabled:cursor-progress"
    >
      <span
        aria-hidden="true"
        className={cx(
          "relative h-5 w-9 rounded-full transition-colors duration-150 motion-reduce:transition-none group-disabled:opacity-60",
          checked ? "bg-action" : "bg-border-strong",
        )}
      >
        <span
          className={cx(
            "absolute left-0.5 top-0.5 size-4 rounded-full bg-on-solid transition-transform duration-150 motion-reduce:transition-none",
            checked && "translate-x-4",
          )}
        />
      </span>
    </Pressable>
  );

  if (layout === "card") {
    return (
      <div className="flex min-w-0 items-center justify-between gap-3 rounded-[10px] bg-sunken py-0.5 pr-1 pl-3">
        <span aria-hidden="true" className="flex min-w-0 flex-col text-[13px]">
          <span className="text-text">{t("extraCostApproval.column")}</span>
          <span className="text-text-muted">{stateLabel}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1">
          {pending ? <Spinner size="sm" /> : null}
          {control}
        </span>
      </div>
    );
  }

  return (
    <span className="-my-2 -ml-1.5 inline-flex items-center gap-1 whitespace-nowrap">
      {control}
      <span className={cx("text-[13px]", checked ? "text-text" : "text-text-muted")} aria-hidden="true">
        {stateLabel}
      </span>
      {pending ? <Spinner size="sm" /> : null}
    </span>
  );
};
