import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Branch } from "../../../entities/branch";
import { renderWithProviders } from "../../../test/test-utils";
import BranchEditModal from "./BranchEditModal";

// PATCH /branches/:id — so'rov tanasini aynan serverga ketadigan ko'rinishda tekshiramiz.
const mocks = vi.hoisted(() => ({ patch: vi.fn(), get: vi.fn(), post: vi.fn() }));
vi.mock("../../../shared/api/instance", () => ({
  api: { patch: mocks.patch, get: mocks.get, post: mocks.post },
}));

// Yuqori filial tanlovi (GET /branches) — tarmoqsiz.
vi.mock("../../branch/lib/branchFormOptions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../branch/lib/branchFormOptions")>()),
  useParentBranchOptions: () => ({
    data: {
      data: [
        { id: "1", name: "Bosh ofis", code: "HQ", type: "HQ", level: 0 },
        { id: "7", name: "Samarqand", code: "SAM", type: "REGIONAL", level: 1 },
        { id: "9", name: "Chilonzor PICKUP", code: "CHL", type: "PICKUP", level: 1 },
      ],
    },
    isLoading: false,
  }),
}));

const makeBranch = (overrides: Partial<Branch> = {}): Branch => ({
  id: "1",
  name: "Bosh ofis",
  type: "HQ",
  code: "HQ",
  phone_number: "+998901234567",
  address: "Toshkent sh., Chilonzor 1",
  parent: null,
  level: 0,
  region: { id: "10", name: "Toshkent" },
  district: { id: "100", name: "Chilonzor" },
  status: "active",
  employees_count: 4,
  created_at: "2026-01-10T09:00:00.000Z",
  ...overrides,
});

const hqBranch = makeBranch();
const regionalBranch = makeBranch({
  id: "7",
  name: "Samarqand",
  type: "REGIONAL",
  code: "SAM",
  parent_id: "1",
  parent: { id: "1", name: "Bosh ofis" },
  level: 1,
  address: "Samarqand sh., Registon 5",
});

const renderModal = (initialData: Branch) => {
  const onClose = vi.fn();
  renderWithProviders(<BranchEditModal open initialData={initialData} onClose={onClose} />);
  return { onClose };
};

describe("BranchEditModal — HQ (bosh ofis) tahriri", () => {
  beforeEach(() => {
    mocks.patch.mockReset();
    mocks.patch.mockResolvedValue({ data: { statusCode: 200, message: "Branch updated", data: {} } });
  });

  it("shows the type fixed as HQ and the parent picker disabled", async () => {
    renderModal(hqBranch);

    // v2: tur — segment (radiogroup «Filial turi»): HQ tanlangan, hamma variant qulflangan.
    const type = await screen.findByRole("radiogroup", { name: "Filial turi" });
    expect(within(type).getByRole("radio", { name: "Bosh ofis" })).toBeChecked();
    for (const radio of within(type).getAllByRole("radio")) expect(radio).toBeDisabled();
    expect(screen.getByText("Bosh ofis turini o'zgartirib bo'lmaydi")).toBeInTheDocument();
    // Yuqori filial — qidiruvli `Select` (combobox), HQ da o'chiq.
    const parent = screen.getByRole("combobox", { name: "Yuqori filial" });
    expect(parent).toBeDisabled();
    expect(parent).toHaveAttribute("placeholder", "Bosh ofis uchun yuqori filial kerak emas");
  });

  it("submits type HQ with no parent_id and closes on success", async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal(hqBranch);

    await user.click(await screen.findByRole("button", { name: "Saqlash" }));

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1));
    const [url, payload] = mocks.patch.mock.calls[0];
    expect(url).toBe("branches/1");
    expect(payload).toEqual({
      name: "Bosh ofis",
      type: "HQ",
      code: "HQ",
      phone_number: "+998901234567",
      address: "Toshkent sh., Chilonzor 1",
    });
    expect(payload).not.toHaveProperty("parent_id");
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("locks the short code — the backend finds the head office by it", async () => {
    renderModal(hqBranch);

    const code = await screen.findByRole("textbox", { name: "Qisqa nom" });
    expect(code).toBeDisabled();
    expect(code).toHaveValue("HQ");
    expect(
      screen.getByText("Bosh ofisning qisqa nomini o'zgartirib bo'lmaydi — tizim bosh ofisni shu nom bilan topadi"),
    ).toBeInTheDocument();
  });

  it("renames an HQ that has no phone and does not send an empty phone", async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal(makeBranch({ name: "HQ Toshkent", phone_number: "" }));

    const name = await screen.findByRole("textbox", { name: "Filial nomi" });
    await user.clear(name);
    await user.type(name, "Bosh ofis (Toshkent)");
    await user.click(screen.getByRole("button", { name: "Saqlash" }));

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1));
    expect(mocks.patch.mock.calls[0][1]).toEqual({
      name: "Bosh ofis (Toshkent)",
      type: "HQ",
      code: "HQ",
      address: "Toshkent sh., Chilonzor 1",
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("never sends a stale parent for HQ even if the record still carries one", async () => {
    const user = userEvent.setup();
    renderModal(makeBranch({ parent_id: "7", parent: { id: "7", name: "Samarqand" } }));

    await user.click(await screen.findByRole("button", { name: "Saqlash" }));

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1));
    expect(mocks.patch.mock.calls[0][1]).not.toHaveProperty("parent_id");
    expect(mocks.patch.mock.calls[0][1]).toMatchObject({ type: "HQ" });
  });
});

describe("BranchEditModal — oddiy filial (o'zgarmagan)", () => {
  beforeEach(() => {
    mocks.patch.mockReset();
    mocks.patch.mockResolvedValue({ data: { statusCode: 200, message: "Branch updated", data: {} } });
  });

  it("keeps the type and parent pickers editable", async () => {
    renderModal(regionalBranch);

    const type = await screen.findByRole("radiogroup", { name: "Filial turi" });
    expect(within(type).getByRole("radio", { name: "Viloyat" })).toBeChecked();
    expect(within(type).getByRole("radio", { name: "Viloyat" })).toBeEnabled();
    expect(within(type).getByRole("radio", { name: "Aralash" })).toBeEnabled();
    // HQ yagona — boshqa filialni HQ qilib bo'lmaydi.
    expect(within(type).getByRole("radio", { name: "Bosh ofis" })).toBeDisabled();
    const parent = screen.getByRole("combobox", { name: "Yuqori filial" });
    expect(parent).toBeEnabled();
    expect(parent).toHaveValue("Bosh ofis (HQ) · Bosh ofis");
  });

  it("submits the selected type together with parent_id", async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal(regionalBranch);

    await user.click(await screen.findByRole("button", { name: "Saqlash" }));

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1));
    expect(mocks.patch).toHaveBeenCalledWith("branches/7", {
      name: "Samarqand",
      parent_id: "1",
      type: "REGIONAL",
      code: "SAM",
      phone_number: "+998901234567",
      address: "Samarqand sh., Registon 5",
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("still requires a parent for a non-PICKUP branch", async () => {
    const user = userEvent.setup();
    renderModal(makeBranch({ ...regionalBranch, parent_id: undefined, parent: null }));

    await user.click(await screen.findByRole("button", { name: "Saqlash" }));

    // Xato maydon ostida (`Field error`) va maydonga ulangan (`aria-invalid` + `aria-errormessage`).
    const parent = screen.getByRole("combobox", { name: "Yuqori filial" });
    await waitFor(() => expect(parent).toHaveAttribute("aria-invalid", "true"));
    const errorId = parent.getAttribute("aria-errormessage");
    expect(errorId && document.getElementById(errorId)).toHaveTextContent("Yuqori filialni tanlang");
    expect(mocks.patch).not.toHaveBeenCalled();
  });
});

describe("BranchEditModal — server rad etishi jim qolmaydi", () => {
  beforeEach(() => {
    mocks.patch.mockReset();
  });

  it("shows an unmapped backend message and keeps the modal open", async () => {
    const user = userEvent.setup();
    mocks.patch.mockRejectedValue({
      isAxiosError: true,
      message: "Request failed with status code 400",
      response: { status: 400, data: { statusCode: 400, message: "HQ filial turini o'zgartirib bo'lmaydi" } },
    });
    const { onClose } = renderModal(hqBranch);

    await user.click(await screen.findByRole("button", { name: "Saqlash" }));

    expect(await screen.findByText("HQ filial turini o'zgartirib bo'lmaydi")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows a non-HQ server rejection too (e.g. 403)", async () => {
    const user = userEvent.setup();
    mocks.patch.mockRejectedValue({
      isAxiosError: true,
      response: { status: 403, data: { statusCode: 403, message: "Forbidden resource" } },
    });
    const { onClose } = renderModal(regionalBranch);

    await user.click(await screen.findByRole("button", { name: "Saqlash" }));

    expect(await screen.findByText("Forbidden resource")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("BranchEditModal — PICKUP tahriri (ilgari saqlanmasdi)", () => {
  const pickupBranch = makeBranch({
    id: "18",
    name: "Toshkent PICKUP",
    type: "PICKUP",
    code: "PCK",
    parent_id: "1",
    parent: { id: "1", name: "Bosh ofis" },
    level: 1,
    address: "Toshkent sh., Yunusobod",
  });

  beforeEach(() => {
    mocks.patch.mockReset();
    mocks.patch.mockResolvedValue({ data: { statusCode: 200, message: "Branch updated", data: {} } });
  });

  it("⭐ PICKUP saqlanganda tanlangan yuqori filial yuboriladi (ilgari '' ketardi → 400)", async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal(pickupBranch);

    await user.click(await screen.findByRole("button", { name: "Saqlash" }));

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1));
    expect(mocks.patch.mock.calls[0][0]).toBe("branches/18");
    expect(mocks.patch.mock.calls[0][1]).toMatchObject({ type: "PICKUP", parent_id: "1" });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("PICKUP uchun yuqori filial tanlovi ochiq", async () => {
    renderModal(pickupBranch);

    const parent = await screen.findByRole("combobox", { name: "Yuqori filial" });
    expect(parent).toBeEnabled();
    expect(parent).toHaveValue("Bosh ofis (HQ) · Bosh ofis");
  });

  it("yuqori filialsiz PICKUP saqlanmaydi", async () => {
    const user = userEvent.setup();
    renderModal(makeBranch({ ...pickupBranch, parent_id: undefined, parent: null }));

    await user.click(await screen.findByRole("button", { name: "Saqlash" }));

    // Xato maydon ostida (`Field error`) va maydonga ulangan (`aria-invalid` + `aria-errormessage`).
    const parent = screen.getByRole("combobox", { name: "Yuqori filial" });
    await waitFor(() => expect(parent).toHaveAttribute("aria-invalid", "true"));
    const errorId = parent.getAttribute("aria-errormessage");
    expect(errorId && document.getElementById(errorId)).toHaveTextContent("Yuqori filialni tanlang");
    expect(mocks.patch).not.toHaveBeenCalled();
  });
});
