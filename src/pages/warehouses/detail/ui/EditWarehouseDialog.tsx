// dizayn-v2: (maket yo'q) superadmin-warehouse-create-dialog
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Building2, Lock, Pencil, User } from "lucide-react";
import { useBranchEmployees } from "../../../../entities/branch";
import { useUpdateWarehouse, type Warehouse } from "../../../../entities/warehouse";
import { getErrorStatus } from "../../../../shared/lib/errorKind";
import { notify } from "../../../../shared/lib/notify";
import { Button, Dialog, Field, Select, TextInput, type SelectOption } from "../../../../shared/ui/primitives";
import { useWarehouseText } from "../../model/useWarehouseText";
import { warehouseEditPatch } from "../model/warehouseEditPatch";

/** Backend chegaralari (`UpdateWarehouseRequestDto`). */
const NAME_MAX = 160;
const ADDRESS_MAX = 255;

type Errors = Partial<Record<"name", string>>;

export type EditWarehouseDialogProps = {
  open: boolean;
  warehouse: Warehouse | null;
  onClose: () => void;
};

/**
 * OMBORNI TAHRIRLASH (ombor e2e A07, ega 2026-12-16: «Ha, qo'shilsin»): superadmin va admin — tafsilotdagi «⋯» →
 * «Tahrirlash». Maket yo'q — eng yaqini «Ombor ochish» oynasi (`superadmin-warehouse-create-dialog`): o'sha maydonlar,
 * filial esa faqat o'qiladi (ombor filialga bog'langan, ko'chirilmaydi). «Ombor nomi *», «Mas'ul xodim» (filial
 * menejerlari `GET /branches/:id/users`, rol MANAGER; tozalansa `null` — backend filialning birinchi faol menejerini
 * o'zi biriktiradi; Markaziy omborda — qulf «Belgilanmaydi»), «Manzil» (bo'sh — filial manzili, `null`).
 * `PATCH /warehouses/:id` — faqat o'zgargan maydonlar; hech narsa o'zgarmasa «Saqlash» o'chiq.
 */
export const EditWarehouseDialog = ({ open, warehouse, onClose }: EditWarehouseDialogProps) => {
  const text = useWarehouseText();
  const { t } = text;
  const update = useUpdateWarehouse();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [managerUserId, setManagerUserId] = useState("");
  const [errors, setErrors] = useState<Errors>({});

  const isHq = warehouse?.isHq ?? false;
  const branchId = warehouse?.branchId ?? "";

  // Oyna ochilganda — joriy qiymatlar (oyna yopiq turganda ombor yangilangan bo'lishi mumkin).
  useEffect(() => {
    if (!open || !warehouse) return;
    setName(warehouse.name);
    setAddress(warehouse.address ?? "");
    setManagerUserId(warehouse.managerUserId ?? "");
    setErrors({});
    update.reset();
    // `update` — har renderda yangi obyekt; faqat oyna ochilishi va ombor almashishi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, warehouse?.id]);

  const employees = useBranchEmployees(branchId || undefined, open && Boolean(branchId) && !isHq, { silentError: true });
  const managerOptions = useMemo<SelectOption[]>(() => {
    const options: SelectOption[] = (employees.data ?? [])
      .filter((employee) => String(employee.position ?? "").toUpperCase() === "MANAGER" && employee.user.id)
      .map((employee) => ({
        value: String(employee.user.id),
        label: employee.user.fullName,
        icon: User,
        ...(employee.user.phone && employee.user.phone !== "—" ? { searchText: employee.user.phone } : {}),
      }));
    // Joriy mas'ul ro'yxatda bo'lmasa ham (filialdan ketgan / boshqa rol) — tanlovda ismi bilan ko'rinsin.
    const current = warehouse?.managerUserId;
    if (current && !options.some((option) => option.value === current)) {
      options.unshift({ value: current, label: warehouse?.manager?.name ?? current, icon: User });
    }
    return options;
  }, [employees.data, warehouse?.managerUserId, warehouse?.manager?.name]);

  const patch = warehouse ? warehouseEditPatch(warehouse, { name, address, managerUserId }, isHq) : {};
  const changed = Object.keys(patch).length > 0;
  const busy = update.isPending;

  const close = () => {
    if (busy) return;
    onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!warehouse || busy) return;
    const trimmed = name.trim();
    const nextErrors: Errors = {};
    if (!trimmed) nextErrors.name = t("create.errors.nameRequired");
    else if (trimmed.length > NAME_MAX) nextErrors.name = t("create.errors.nameTooLong", { max: NAME_MAX });
    setErrors(nextErrors);
    if (nextErrors.name || !changed) return;
    try {
      const saved = await update.mutateAsync({ id: warehouse.id, body: patch });
      notify.success(t("edit.success"), { description: saved?.name ?? trimmed });
      onClose();
    } catch (error) {
      if (getErrorStatus(error) === 404) {
        notify.error(t("edit.notFound"));
        onClose();
        return;
      }
      notify.error(t("edit.failed"), { description: text.writeError(error) });
    }
  };

  const branchLabel = warehouse?.branch?.name
    ? warehouse.region?.name && !isHq
      ? `${warehouse.branch.name} · ${warehouse.region.name}`
      : warehouse.branch.name
    : "—";
  const autoManager = t("create.managerAutoNone");

  return (
    <Dialog
      open={open && Boolean(warehouse)}
      onClose={close}
      busy={busy}
      size="lg"
      className="md:max-w-[600px]"
      icon={Pencil}
      title={t("edit.title")}
      description={warehouse?.name ?? undefined}
      onSubmit={(event) => void submit(event)}
      formProps={{ noValidate: true }}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            {t("actions.cancel")}
          </Button>
          <Button type="submit" loading={busy} loadingText={t("edit.submitting")} disabled={!changed}>
            {t("actions.save")}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-4">
        <Field label={t("create.branch")} hint={t("edit.branchHint")} className="col-span-full">
          <TextInput
            value={branchLabel}
            readOnly
            icon={Building2}
            suffix={<Lock size={16} aria-hidden="true" className="text-text-subtle" />}
          />
        </Field>
        <Field label={t("create.name")} required error={errors.name} className="col-span-full">
          <TextInput
            value={name}
            onValueChange={(value) => {
              setName(value);
              setErrors((previous) => ({ ...previous, name: undefined }));
            }}
            placeholder={t("create.namePlaceholder")}
            maxLength={NAME_MAX}
            autoComplete="off"
            readOnly={busy}
          />
        </Field>
        {isHq ? (
          <Field label={t("create.manager")} hint={t("create.hqManagerHint")} className="col-span-full">
            <TextInput
              value={t("create.hqManagerValue")}
              readOnly
              suffix={<Lock size={16} aria-hidden="true" className="text-text-subtle" />}
            />
          </Field>
        ) : (
          <Field
            label={t("create.manager")}
            labelAs="span"
            optional
            hint={employees.isError ? t("create.managersLoadFailed") : t("edit.managerHint")}
            className="col-span-full"
          >
            <Select
              options={managerOptions}
              value={managerUserId || null}
              onChange={(next) => setManagerUserId(next ?? "")}
              clearable
              searchable
              icon={User}
              placeholder={autoManager}
              loading={employees.isLoading}
              noOptionsText={t("create.noManager")}
              disabled={busy}
            />
          </Field>
        )}
        <Field label={t("create.address")} hint={t("create.addressHint")} className="col-span-full">
          <TextInput
            value={address}
            onValueChange={setAddress}
            placeholder={
              warehouse?.branch?.address && warehouse.branch.address.trim().length > 2
                ? warehouse.branch.address
                : t("create.addressPlaceholder")
            }
            maxLength={ADDRESS_MAX}
            autoComplete="off"
            readOnly={busy}
          />
        </Field>
      </div>
    </Dialog>
  );
};
