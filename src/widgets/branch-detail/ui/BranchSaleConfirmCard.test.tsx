import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import type { Branch } from "../../../entities/branch";
import BranchSaleConfirmCard from "./BranchSaleConfirmCard";

const mocks = vi.hoisted(() => ({ patch: vi.fn() }));

vi.mock("../../../shared/api/instance", () => ({
  api: { patch: mocks.patch },
}));

const makeBranch = (extra: Partial<Branch> = {}): Branch => ({
  id: "15",
  name: "Xorazm",
  type: "REGIONAL",
  region: { id: "1", name: "Xorazm" },
  district: { id: "2", name: "Urganch" },
  address: "—",
  status: "active",
  employees_count: 3,
  created_at: "2026-10-01",
  sale_confirm_hours: null,
  ...extra,
});

const stateFor = (role: string) =>
  ({ role: { id: `${role}-1`, role, region: null, name: role } }) as never;

/**
 * (ega 2026-12-11) «Market pulini tasdiqlash muddati»: Xorazm 72, Andijon 48, Toshkent 24 soat. Bo'sh — 48.
 * Faqat superadmin/admin, HQ ham.
 */
describe("Filial tafsiloti — «Market pulini tasdiqlash muddati»", () => {
  beforeEach(() => {
    mocks.patch.mockReset();
    mocks.patch.mockResolvedValue({ data: { data: {} } });
  });

  it("⭐ superadmin: bo'sh (48) → 72 yozadi — PATCH /branches/15 { sale_confirm_hours: 72 }", async () => {
    const user = userEvent.setup();
    renderWithProviders(<BranchSaleConfirmCard branch={makeBranch()} />, {
      preloadedState: stateFor("superadmin"),
    });

    expect(screen.getByRole("heading", { name: "Market pulini tasdiqlash" })).toBeInTheDocument();
    const input = screen.getByLabelText("Tasdiqlash muddati");
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("placeholder", "48");
    expect(screen.getByText(/Bo'sh qoldirilsa — 48 soat/)).toBeInTheDocument();
    const save = screen.getByRole("button", { name: "Saqlash" });
    expect(save).toBeDisabled();

    await user.type(input, "72");
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith(expect.stringMatching(/branches\/15$/), {
        sale_confirm_hours: 72,
      }),
    );
    expect(await screen.findByText("Tasdiqlash muddati: 72 soat")).toBeInTheDocument();
  });

  it("admin: HQ (Toshkent) 24 → bo'shatadi — `null` (sukut 48)", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <BranchSaleConfirmCard branch={makeBranch({ type: "HQ", sale_confirm_hours: 24 })} />,
      {
        preloadedState: stateFor("admin"),
      },
    );

    const input = screen.getByLabelText("Tasdiqlash muddati");
    expect(input).toHaveValue("24");
    await user.clear(input);
    await user.click(screen.getByRole("button", { name: "Saqlash" }));

    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith(expect.stringMatching(/branches\/15$/), {
        sale_confirm_hours: null,
      }),
    );
    expect(
      await screen.findByText("Tasdiqlash muddati sukutga qaytdi (48 soat)"),
    ).toBeInTheDocument();
  });

  it("720 dan katta — xato, «Saqlash» o'chiq, so'rov yo'q", async () => {
    const user = userEvent.setup();
    renderWithProviders(<BranchSaleConfirmCard branch={makeBranch()} />, {
      preloadedState: stateFor("superadmin"),
    });

    await user.type(screen.getByLabelText("Tasdiqlash muddati"), "999");
    expect(screen.getByText("0 dan 720 gacha butun son kiriting")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Saqlash" })).toBeDisabled();
    expect(mocks.patch).not.toHaveBeenCalled();
  });

  it("backend xatosi — xabar chiqadi", async () => {
    const user = userEvent.setup();
    mocks.patch.mockRejectedValue({ response: { status: 403, data: { message: "Ruxsat yo'q" } } });
    renderWithProviders(<BranchSaleConfirmCard branch={makeBranch()} />, {
      preloadedState: stateFor("superadmin"),
    });

    await user.type(screen.getByLabelText("Tasdiqlash muddati"), "72");
    await user.click(screen.getByRole("button", { name: "Saqlash" }));
    expect(await screen.findByText("Muddatni saqlab bo'lmadi")).toBeInTheDocument();
  });

  it.each(["manager", "registrator", "market"])("%s — karta ko'rinmaydi", (role) => {
    renderWithProviders(<BranchSaleConfirmCard branch={makeBranch()} />, {
      preloadedState: stateFor(role),
    });
    expect(screen.queryByText("Market pulini tasdiqlash")).not.toBeInTheDocument();
  });
});
