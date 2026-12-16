import type { UpdateWarehouseRequest, Warehouse } from "../../../../entities/warehouse";

/** O'zgargan maydonlar — faqat ular `PATCH` ga ketadi (bo'sh manzil / mas'ul — `null`). */
export const warehouseEditPatch = (
  warehouse: Pick<Warehouse, "name" | "address" | "managerUserId">,
  form: { name: string; address: string; managerUserId: string },
  isHq: boolean,
): UpdateWarehouseRequest => {
  const body: UpdateWarehouseRequest = {};
  const name = form.name.trim();
  if (name !== warehouse.name) body.name = name;
  const address = form.address.trim() || null;
  if (address !== ((warehouse.address ?? "").trim() || null)) body.address = address;
  // Markaziy omborda mas'ul yo'q — backend aniq id ni 400 bilan rad etadi; umuman yuborilmaydi.
  if (!isHq) {
    const managerUserId = form.managerUserId || null;
    if (managerUserId !== (warehouse.managerUserId || null)) body.manager_user_id = managerUserId;
  }
  return body;
};
