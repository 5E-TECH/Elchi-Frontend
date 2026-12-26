import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useOrders } from "../../../../../entities/orders";
import { resetRollbackKeys } from "../../../../../entities/orders/rollbackIdempotency";
import { renderWithProviders } from "../../../../../test/test-utils";
import { pickRollbackReason } from "../../../../../test/rollbackReason";
import { Button } from "../../../../../shared/ui/primitives";
import RollbackOrderDialog from "./RollbackOrderDialog";
import type { ActionOrder } from "./orderActionModel";
import { useRollbackOrderFlow } from "./useRollbackOrderFlow";

/**
 * BE #1106 (2026-12-26, EL-110850): «Bekor qilindi» ga qaytarishda superadmin «Posilka hozir qayerda?» savoliga
 * javob beradi — «Filialda — {nom}» / «Kuryerda — {ism}» (joyi o'zgarmaydi) yoki «Bosh ofisda» (buyurtma darhol
 * marketga topshirish ro'yxatiga chiqadi). Hech biri oldindan tanlanmagan; tanlanmaguncha tasdiq o'chiq. Menejer /
 * kuryerda savol yo'q (BE ularga «Bosh ofisda» ni ruxsat bermaydi).
 */

const apiMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("../../../../../shared/api/api", () => ({ api: apiMock, LONG_REQUEST_TIMEOUT_MS: 120000 }));

type ParcelOrder = ActionOrder & Record<string, unknown>;

/** Filial menejeri sotgan, to'langan buyurtma — posilka (yozuvda) sotgan filialda. */
const PAID_AT_BRANCH: ParcelOrder = {
  id: "10850",
  status: "paid",
  total_price: 120000,
  where_deliver: "center",
  market: { name: "Sinov Market" },
  customer: { name: "Sinov Mijoz", phone_number: "+998901112233" },
  district: { name: "Sinov tumani" },
  holder_type: "BRANCH",
  holder_branch_id: "14",
  holder_courier_id: null,
  branch_id: "14",
  branch: { id: "14", name: "Sinov filiali" },
};

const SOLD_BY_COURIER: ParcelOrder = {
  ...PAID_AT_BRANCH,
  id: "10062",
  status: "sold",
  holder_type: "COURIER",
  holder_branch_id: null,
  holder_courier_id: "289",
  courier_id: "289",
  courier: { id: "289", name: "Sinov Kuryer" },
};

const Harness = ({ order, askParcelPlace }: { order: ParcelOrder; askParcelPlace: boolean }) => {
  const { RollbackOrder } = useOrders();
  const rollback = useRollbackOrderFlow<ParcelOrder>({ mutation: RollbackOrder });
  return (
    <>
      <Button onClick={() => rollback.open(order)}>Ochish</Button>
      <RollbackOrderDialog {...rollback.dialogProps} variant="manager" askParcelPlace={askParcelPlace} />
    </>
  );
};

const rollbackCalls = () => apiMock.post.mock.calls.filter(([url]) => String(url).startsWith("orders/rollback/"));

const openDialog = async (order: ParcelOrder, askParcelPlace = true) => {
  const user = userEvent.setup();
  renderWithProviders(<Harness order={order} askParcelPlace={askParcelPlace} />);
  await user.click(screen.getByRole("button", { name: "Ochish" }));
  const dialog = await screen.findByRole("alertdialog", { name: "Buyurtmani qaytarish" });
  return { user, dialog };
};

const chooseCancelTarget = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) => {
  await user.click(within(dialog).getByRole("radio", { name: "Bekor qilish" }));
};

describe("qaytarish «Bekor qilindi» — «Posilka hozir qayerda?» (BE #1106)", () => {
  beforeEach(() => {
    resetRollbackKeys();
    apiMock.get.mockReset();
    apiMock.post.mockReset();
    apiMock.get.mockResolvedValue({ data: { statusCode: 200, data: [] } });
    apiMock.post.mockResolvedValue({
      data: {
        statusCode: 200,
        message:
          "Order CANCELLED holatiga qaytarildi. Posilka Bosh ofisda deb belgilandi — marketga topshirish ro'yxatida",
        data: { parcel_place: "hq" },
      },
    });
  });

  it("⭐ superadmin: savol faqat «Bekor qilish» da; hech biri tanlanmagan; «Bosh ofisda» → parcel_place: hq", async () => {
    const { user, dialog } = await openDialog(PAID_AT_BRANCH);
    // «Kutilmoqda» (sukut) — savol yo'q.
    expect(within(dialog).queryByRole("group", { name: /Posilka hozir qayerda/ })).not.toBeInTheDocument();

    await chooseCancelTarget(user, dialog);
    const question = within(dialog).getByRole("group", { name: /Posilka hozir qayerda/ });
    const current = within(question).getByRole("radio", { name: /^Filialda — Sinov filiali/ });
    const hq = within(question).getByRole("radio", { name: /^Bosh ofisda/ });
    expect(current).not.toBeChecked();
    expect(hq).not.toBeChecked();
    expect(question).toHaveTextContent("Marketga topshirish ro'yxatiga darhol chiqadi");

    await pickRollbackReason(user, "Adashib bosildi", { scope: dialog });
    const confirm = within(dialog).getByRole("button", { name: "Ha, qaytarish" });
    // Sabab bor, joy hali aytilmagan — tasdiq o'chiq.
    expect(confirm).toBeDisabled();
    await user.click(hq);
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    const [call] = rollbackCalls();
    expect(call[0]).toBe("orders/rollback/10850");
    expect(call[1]).toEqual({ target_status: "cancelled", reason: "mistake", parcel_place: "hq" });
    // Server izohi xabarda.
    expect(await screen.findByText(/Posilka Bosh ofisda deb belgilandi — marketga topshirish ro'yxatida/)).toBeInTheDocument();
  });

  it("superadmin: «Filialda — …» → parcel_place: current (joyi o'zgarmaydi)", async () => {
    apiMock.post.mockResolvedValue({ data: { statusCode: 200, message: "Order CANCELLED holatiga qaytarildi", data: {} } });
    const { user, dialog } = await openDialog(PAID_AT_BRANCH);
    await chooseCancelTarget(user, dialog);
    await pickRollbackReason(user, "Adashib bosildi", { scope: dialog });
    await user.click(within(dialog).getByRole("radio", { name: /^Filialda — Sinov filiali/ }));
    await user.click(within(dialog).getByRole("button", { name: "Ha, qaytarish" }));

    await waitFor(() => expect(rollbackCalls()).toHaveLength(1));
    expect(rollbackCalls()[0][1]).toEqual({ target_status: "cancelled", reason: "mistake", parcel_place: "current" });
  });

  it("kuryer qo'lidagi posilka: «Kuryerda — {ism}» varianti", async () => {
    const { user, dialog } = await openDialog(SOLD_BY_COURIER);
    await chooseCancelTarget(user, dialog);
    expect(within(dialog).getByRole("radio", { name: /^Kuryerda — Sinov Kuryer/ })).not.toBeChecked();
  });

  it("filial nomi javobda yo'q — `GET branches/:id` dan olinadi", async () => {
    apiMock.get.mockImplementation(async (url: string) =>
      url === "branches/21"
        ? { data: { statusCode: 200, data: { id: "21", name: "Boshqa filial" } } }
        : { data: { statusCode: 200, data: [] } },
    );
    const { user, dialog } = await openDialog({ ...PAID_AT_BRANCH, holder_branch_id: "21" });
    await chooseCancelTarget(user, dialog);
    expect(await within(dialog).findByRole("radio", { name: /^Filialda — Boshqa filial/ })).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledWith("branches/21");
  });

  it("«Kutilmoqda» ga qaytarishda savol yo'q va parcel_place yuborilmaydi", async () => {
    const { user, dialog } = await openDialog(PAID_AT_BRANCH);
    await pickRollbackReason(user, "Adashib bosildi", { scope: dialog });
    await user.click(within(dialog).getByRole("button", { name: "Ha, qaytarish" }));
    await waitFor(() => expect(rollbackCalls()).toHaveLength(1));
    expect(rollbackCalls()[0][1]).toEqual({ target_status: "waiting", reason: "mistake" });
  });

  it("posilka allaqachon Bosh ofisda — savol yo'q", async () => {
    const { user, dialog } = await openDialog({
      ...PAID_AT_BRANCH,
      holder_type: "HQ",
      holder_branch_id: null,
    });
    await chooseCancelTarget(user, dialog);
    expect(within(dialog).queryByRole("group", { name: /Posilka hozir qayerda/ })).not.toBeInTheDocument();
    await pickRollbackReason(user, "Adashib bosildi", { scope: dialog });
    await user.click(within(dialog).getByRole("button", { name: "Ha, qaytarish" }));
    await waitFor(() => expect(rollbackCalls()).toHaveLength(1));
    expect(rollbackCalls()[0][1]).toEqual({ target_status: "cancelled", reason: "mistake" });
  });

  it("⭐ menejer (askParcelPlace yo'q): «Bekor qilish» da savol yo'q, joy so'ralmaydi — avvalgi tana", async () => {
    const { user, dialog } = await openDialog({ ...PAID_AT_BRANCH, status: "sold" }, false);
    await chooseCancelTarget(user, dialog);
    expect(within(dialog).queryByRole("group", { name: /Posilka hozir qayerda/ })).not.toBeInTheDocument();
    await pickRollbackReason(user, "Adashib bosildi", { scope: dialog });
    await user.click(within(dialog).getByRole("button", { name: "Ha, qaytarish" }));
    await waitFor(() => expect(rollbackCalls()).toHaveLength(1));
    expect(rollbackCalls()[0][1]).toEqual({ target_status: "cancelled", reason: "mistake" });
    // Menejerga filial / foydalanuvchi so'rovi ham ketmaydi.
    expect(apiMock.get).not.toHaveBeenCalledWith("branches/14");
  });
});
