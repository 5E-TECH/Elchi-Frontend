import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import type { User, UserRole } from "../../../entities/user/types/user";
import i18n from "../../../i18n";
import { UserDetailView } from "./UserDetailView";

/**
 * Yangi v2 tafsilot (`/all-users/:id`, `/new-orders/userDetail/:id`) — eski (o'chirilgan) `UserDetailWidget` testlaridagi
 * holatlar shu yerda: kuryer o'tkazish tugmasi (faqat superadmin/admin va faqat kuryer), har kalit
 * mutatsiyasi va xabarlari, «Telegram guruhi» kartasi kimga chiqishi (TG-B).
 */

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  updateMarketAddOrder: vi.fn(),
  updateMarketExpenseProof: vi.fn(),
  updateMarketCancelledHandoverQr: vi.fn(),
  updateMarketExtraCost: vi.fn(),
  updateMarketCashboxDebt: vi.fn(),
  updateMarketSaleConfirm: vi.fn(),
  updateMarketProblemPhone: vi.fn(),
  updateMarketTelegramGroupPii: vi.fn(),
}));

// Tarif chegarasi so'rovi (ega 2026-12-24) — `tariffLimits.forms.test.tsx` da tekshiriladi.
vi.mock("../../../entities/user/api/tariffLimits", () => ({ useTariffLimits: () => ({ data: undefined }) }));

vi.mock("../../../entities/user/api/userApi", () => ({
  useUser: () => ({
    updateUser: { mutateAsync: mocks.updateUser, isPending: false },
    updateMarketAddOrder: { mutateAsync: mocks.updateMarketAddOrder, isPending: false },
    updateMarketExpenseProof: { mutateAsync: mocks.updateMarketExpenseProof, isPending: false },
    updateMarketCancelledHandoverQr: { mutateAsync: mocks.updateMarketCancelledHandoverQr, isPending: false },
    updateMarketExtraCost: { mutateAsync: mocks.updateMarketExtraCost, isPending: false },
    updateMarketCashboxDebt: { mutateAsync: mocks.updateMarketCashboxDebt, isPending: false },
    updateMarketSaleConfirm: { mutateAsync: mocks.updateMarketSaleConfirm, isPending: false },
    updateMarketProblemPhone: { mutateAsync: mocks.updateMarketProblemPhone, isPending: false },
    updateMarketTelegramGroupPii: { mutateAsync: mocks.updateMarketTelegramGroupPii, isPending: false },
    useGetUserById: () => ({ data: undefined, isLoading: false }),
    updateMyProfile: { mutateAsync: vi.fn(), isPending: false },
  }),
}));

// Karta o'z so'rovlarini yuboradi (o'z testi — `MarketTelegramGroupsCard.test.tsx`); bu yerda faqat kim ko'radi.
vi.mock("./MarketTelegramGroupsCard", () => ({
  MarketTelegramGroupsCard: ({ user, mode }: { user: User; mode: string }) => (
    <section aria-label="Telegram guruhi" data-mode={mode} data-market-id={user.id} />
  ),
}));

// «Xizmat viloyatlari» ham o'z so'rovlarini yuboradi (o'z testi — `CourierRegionsCard.test.tsx`); bu yerda kim ko'radi.
vi.mock("./CourierRegionsCard", () => ({
  CourierRegionsCard: ({ user }: { user: User }) => (
    <section aria-label="Xizmat viloyatlari" data-courier-id={user.id} />
  ),
}));

// «Hisob» (B1te60bD) o'z so'rovlarini yuboradi (o'z testi — `OperatorAccountSection.test.tsx`); bu yerda kim ko'radi.
vi.mock("./OperatorAccountSection", () => ({
  OperatorAccountSection: ({ operatorId, marketName }: { operatorId: string; marketName?: string | null }) => (
    <section aria-label="Operator hisobi" data-operator-id={operatorId} data-market={marketName ?? ""} />
  ),
}));

// «Maosh hisobi» (ega 2026-12-07) o'z so'rovlarini yuboradi (o'z testi — `SalaryAccountSection.test.tsx`); bu yerda kim
// ko'radi va qaysi xodim bilan.
vi.mock("./SalaryAccountSection", () => ({
  SalaryAccountSection: ({
    userId,
    userRole,
    viewerRole,
    isSelf,
  }: {
    userId: string;
    userRole: string;
    viewerRole: string | null;
    isSelf: boolean;
  }) => (
    <section
      aria-label="Maosh hisobi"
      data-user-id={userId}
      data-user-role={userRole}
      data-viewer-role={viewerRole ?? ""}
      data-self={String(isSelf)}
    />
  ),
}));

vi.mock("../../../features/courier-transfer-branch", () => ({
  TransferCourierButton: ({
    courierId,
    courierName,
    variant,
  }: {
    courierId: string;
    courierName?: string;
    variant?: string;
  }) => (
    <button type="button" data-testid={`transfer-${courierId}`} data-variant={variant}>
      {courierName}
    </button>
  ),
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

const makeUser = (role: UserRole, overrides: Partial<User> = {}): User => ({
  id: "201",
  name: "Baraka Shop",
  phone_number: "+998903152241",
  username: "baraka_shop",
  role,
  status: "active",
  salary: 0,
  payment_day: null,
  createdAt: "2026-09-29T09:00:00.000Z",
  updatedAt: "2026-10-05T09:00:00.000Z",
  is_deleted: false,
  tariff_home: 35000,
  tariff_center: 25000,
  default_tariff: "home",
  add_order: true,
  cancelled_handover_qr_required: true,
  expense_proof_conditions: ["sell_any"],
  ...overrides,
});

const stateFor = (role: string, branchName?: string) =>
  ({
    role: { id: `${role}-1`, role, region: null, name: role },
    ...(branchName
      ? {
          user: {
            user: { id: `${role}-1`, role, branch: { branch: { id: "44", name: branchName, type: "REGIONAL" } } },
            isAuthenticated: true,
            accessToken: null,
            loading: false,
            isAppInitializing: false,
            error: null,
          },
        }
      : {}),
  }) as never;

const renderView = (user: User, viewerRole: string, branchName?: string) =>
  renderWithProviders(<UserDetailView user={user} />, { preloadedState: stateFor(viewerRole, branchName) });

describe("UserDetailView — sarlavha va kartalar (maket `superadmin-users-detail`)", () => {
  it("market: ism + holat, «Market · Login: …», Aloqa va sanalar, Ruxsatlar, Tarif", () => {
    renderView(makeUser("market"), "superadmin");

    expect(screen.getByRole("heading", { level: 1, name: "Baraka Shop" })).toBeInTheDocument();
    expect(screen.getByText("Faol")).toBeInTheDocument();
    expect(screen.getByText("Market · Login: baraka_shop")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Foydalanuvchilar" })).toHaveAttribute("href", "/all-users");
    const contact = screen.getByRole("region", { name: "Aloqa va sanalar" });
    expect(contact).toHaveTextContent("+998 90 315 22 41");
    expect(contact).toHaveTextContent("29.09.2026");
    expect(contact).toHaveTextContent("05.10.2026");
    expect(screen.getByRole("region", { name: "Ruxsatlar" })).toHaveTextContent("O'zgarish darhol saqlanadi");
    const tariff = screen.getByRole("region", { name: "Tarif" });
    expect(tariff).toHaveTextContent("Uygacha");
    expect(tariff).toHaveTextContent("35 000 so'm");
    expect(tariff).toHaveTextContent("25 000 so'm");
    // «Faoliyat» — Taklif, chizilmaydi.
    expect(screen.queryByText("Faoliyat")).not.toBeInTheDocument();
  });

  it("kGIjOciz: superadmin kuryer tafsilotida — kuryerning o'z filiali sarlavhada va «Profil ma'lumotlari» da", () => {
    renderView(
      makeUser("courier", { id: "26", username: "kuryer26", branch_id: "3", branch: { id: "3", name: "QA Filial" } }),
      "superadmin",
    );

    expect(screen.getByText("Kuryer · QA Filial · Login: kuryer26")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Profil ma'lumotlari" })).toHaveTextContent("QA Filial");
  });

  it("kGIjOciz: menejer ko'rinishida filial — foydalanuvchiniki (ko'ruvchiniki emas)", () => {
    renderView(
      makeUser("courier", { name: "Jasur", branch_id: "9", branch: { id: "9", name: "Kattaqo'rg'on filiali" } }),
      "manager",
      "Urgut filiali",
    );

    expect(screen.getByText("Kattaqo'rg'on filiali · +998 90 315 22 41")).toBeInTheDocument();
    expect(screen.queryByText(/Urgut filiali/)).not.toBeInTheDocument();
  });

  it("menejer ko'rinishi: rol va holat badge'lari, «{filial} · {telefon}», «Profil ma'lumotlari»", () => {
    renderView(
      makeUser("registrator", { name: "Kamola Rustamova", salary: 4200000, payment_day: "25" }),
      "manager",
      "Urgut filiali",
    );

    expect(screen.getByText("Ro'yxatchi")).toBeInTheDocument();
    expect(screen.getByText("Urgut filiali · +998 90 315 22 41")).toBeInTheDocument();
    const profile = screen.getByRole("region", { name: "Profil ma'lumotlari" });
    expect(profile).toHaveTextContent("Urgut filiali");
    expect(profile).toHaveTextContent("4 200 000 so'm");
    expect(profile).toHaveTextContent("Har oyning 25-kuni");
    // Menejer ruxsat kalitlarini o'zgartira olmaydi.
    expect(screen.queryByRole("region", { name: "Ruxsatlar" })).not.toBeInTheDocument();
  });

  it("«Tahrirlash» — tahrirlash oynasini ochadi", async () => {
    const user = userEvent.setup();
    renderView(makeUser("courier", { name: "Sherzod Alimov" }), "admin");

    await user.click(screen.getByRole("button", { name: "Tahrirlash" }));

    expect(await screen.findByRole("dialog", { name: "Foydalanuvchini tahrirlash" })).toHaveAccessibleDescription(
      "Sherzod Alimov · Kuryer",
    );
  });
});

describe("UserDetailView — kuryerni boshqa filialga o'tkazish tugmasi", () => {
  it.each(["superadmin", "admin"])("%s kuryer sahifasida v2 tugmani ko'radi", (viewerRole) => {
    renderView(makeUser("courier", { id: "263", name: "E2E Kuryer" }), viewerRole);

    const transfer = screen.getByTestId("transfer-263");
    expect(transfer).toHaveAttribute("data-variant", "secondary");
    expect(transfer).toHaveTextContent("E2E Kuryer");
    expect(screen.getByRole("button", { name: "Tahrirlash" })).toBeInTheDocument();
  });

  it.each(["manager", "registrator", "courier"])("%s kuryer sahifasida tugmani ko'rmaydi", (viewerRole) => {
    renderView(makeUser("courier", { id: "263" }), viewerRole);
    expect(screen.queryByTestId("transfer-263")).not.toBeInTheDocument();
  });

  it.each<UserRole>(["manager", "market", "registrator", "admin"])(
    "kuryer bo'lmagan foydalanuvchida (%s) superadmin ham tugmani ko'rmaydi",
    (userRole) => {
      renderView(makeUser(userRole, { id: "263" }), "superadmin");
      expect(screen.queryByTestId("transfer-263")).not.toBeInTheDocument();
    },
  );
});

describe("UserDetailView — «Parolni tiklash va SMS yuborish» (xtXKLUwT)", () => {
  const action = { name: "Parolni tiklash va SMS yuborish" };
  const stateOf = (role: string, id = "1") => ({ role: { id, role, region: null, name: "Ko'ruvchi" } }) as never;
  const person = (role: UserRole, id = "91") => makeUser(role, { id });

  it.each<[string, UserRole, boolean]>([
    ["superadmin", "admin", true],
    ["superadmin", "market", true],
    ["admin", "courier", true],
    ["admin", "admin", false],
    ["manager", "courier", true],
    ["manager", "registrator", true],
    ["manager", "manager", false],
    ["manager", "market", false],
    ["registrator", "courier", false],
    ["superadmin", "customer", false],
  ])("%s → %s: %s", (viewer, target, visible) => {
    renderWithProviders(<UserDetailView user={person(target)} />, { preloadedState: stateOf(viewer) });
    expect(screen.queryAllByRole("button", action)).toHaveLength(visible ? 1 : 0);
  });

  it("o'zi uchun ko'rinmaydi (backend 403 — parol profilda almashtiriladi)", () => {
    renderWithProviders(<UserDetailView user={person("admin", "7")} />, { preloadedState: stateOf("superadmin", "7") });
    expect(screen.queryByRole("button", action)).not.toBeInTheDocument();
  });
});

describe("UserDetailView — ruxsat kalitlari (darhol saqlanadi)", () => {
  beforeEach(() => {
    Object.values(mocks).forEach((fn) => fn.mockReset().mockResolvedValue({ statusCode: 200 }));
  });

  it("market: «Buyurtma qo'shish» — `add_order` teskarisi va xabar", async () => {
    const user = userEvent.setup();
    renderView(makeUser("market", { add_order: true }), "superadmin");

    const toggle = screen.getByRole("switch", { name: "Buyurtma qo'shish" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await user.click(toggle);

    await waitFor(() => expect(mocks.updateMarketAddOrder).toHaveBeenCalledWith({ id: "201", add_order: false }));
    expect(await screen.findByText("Market uchun buyurtma qo'shish o'chirildi")).toBeInTheDocument();
  });

  it("market: QR talabi — `cancelled_handover_qr_required` (false bo'lmasa yoqiq hisoblanadi)", async () => {
    const user = userEvent.setup();
    renderView(makeUser("market", { cancelled_handover_qr_required: undefined }), "admin");

    const toggle = screen.getByRole("switch", { name: "Bekor qilinganlarni QR bilan topshirish" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await user.click(toggle);

    await waitFor(() =>
      expect(mocks.updateMarketCancelledHandoverQr).toHaveBeenCalledWith({
        id: "201",
        cancelled_handover_qr_required: false,
      }),
    );
  });

  it("market: «Qo'shimcha xarajat» — yopiq marketni ochadi, tasdiq kaliti yopiqda bosilmaydi (w2bDrE3i)", async () => {
    const user = userEvent.setup();
    renderView(makeUser("market", { extra_cost_enabled: false }), "superadmin");

    const toggle = screen.getByRole("switch", { name: "Qo'shimcha xarajat" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("switch", { name: "Market tasdig'i" })).toBeDisabled();
    await user.click(toggle);

    await waitFor(() =>
      expect(mocks.updateMarketExtraCost).toHaveBeenCalledWith({ id: "201", extra_cost_enabled: true }),
    );
    expect(await screen.findByText("Market uchun qo'shimcha xarajat yoqildi")).toBeInTheDocument();
  });

  it("market: «Market tasdig'i» — `extra_cost_requires_approval` (false bo'lmasa yoqiq hisoblanadi)", async () => {
    const user = userEvent.setup();
    renderView(makeUser("market", { extra_cost_enabled: true }), "admin");

    const toggle = screen.getByRole("switch", { name: "Market tasdig'i" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await user.click(toggle);

    await waitFor(() =>
      expect(mocks.updateMarketExtraCost).toHaveBeenCalledWith({
        id: "201",
        extra_cost_requires_approval: false,
      }),
    );
    expect(await screen.findByText("Qo'shimcha xarajat endi tasdiqsiz yoziladi")).toBeInTheDocument();
  });

  it("⭐ market: «Xarajatni Pochta qoplaydi» — sukut o'chiq; yoqilgach «Market tasdig'i» o'chiq va bosilmaydi", async () => {
    const user = userEvent.setup();
    const { unmount } = renderView(makeUser("market", { extra_cost_enabled: true }), "superadmin");

    const toggle = screen.getByRole("switch", { name: "Xarajatni Pochta qoplaydi" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    await user.click(toggle);
    await waitFor(() =>
      expect(mocks.updateMarketExtraCost).toHaveBeenCalledWith({ id: "201", extra_cost_paid_by_post: true }),
    );
    expect(await screen.findByText("Qo'shimcha xarajatni endi Pochta qoplaydi")).toBeInTheDocument();
    unmount();

    renderView(makeUser("market", { extra_cost_enabled: true, extra_cost_paid_by_post: true }), "superadmin");
    expect(screen.getByRole("switch", { name: "Xarajatni Pochta qoplaydi" })).toHaveAttribute("aria-checked", "true");
    const approval = screen.getByRole("switch", { name: "Market tasdig'i" });
    expect(approval).toHaveAttribute("aria-checked", "false");
    expect(approval).toBeDisabled();
  });

  it("market: «Kassa qarzga ishlaydi» — sukut o'chiq, yoqadi va o'chiradi", async () => {
    const user = userEvent.setup();
    const { unmount } = renderView(makeUser("market"), "superadmin");

    const toggle = screen.getByRole("switch", { name: "Kassa qarzga ishlaydi" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    await user.click(toggle);

    await waitFor(() =>
      expect(mocks.updateMarketCashboxDebt).toHaveBeenCalledWith({ id: "201", cashbox_debt_enabled: true }),
    );
    expect(await screen.findByText("Market kassasi qarzga ishlashi yoqildi")).toBeInTheDocument();
    unmount();

    renderView(makeUser("market", { cashbox_debt_enabled: true }), "admin");
    const onToggle = screen.getByRole("switch", { name: "Kassa qarzga ishlaydi" });
    expect(onToggle).toHaveAttribute("aria-checked", "true");
    await user.click(onToggle);
    await waitFor(() =>
      expect(mocks.updateMarketCashboxDebt).toHaveBeenLastCalledWith({ id: "201", cashbox_debt_enabled: false }),
    );
  });

  it("⭐ 2026-12-11 market: «Tasdiqlangan summa» — sukut yoqiq (maydonsiz ham), o'chiradi va yoqadi", async () => {
    const user = userEvent.setup();
    const { unmount } = renderView(makeUser("market"), "superadmin");

    const toggle = screen.getByRole("switch", { name: "Tasdiqlangan summa" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await user.click(toggle);

    await waitFor(() =>
      expect(mocks.updateMarketSaleConfirm).toHaveBeenCalledWith({ id: "201", sale_confirm_enabled: false }),
    );
    expect(await screen.findByText("«Tasdiqlangan summa» o'chirildi")).toBeInTheDocument();
    unmount();

    renderView(makeUser("market", { sale_confirm_enabled: false }), "admin");
    const offToggle = screen.getByRole("switch", { name: "Tasdiqlangan summa" });
    expect(offToggle).toHaveAttribute("aria-checked", "false");
    await user.click(offToggle);
    await waitFor(() =>
      expect(mocks.updateMarketSaleConfirm).toHaveBeenLastCalledWith({ id: "201", sale_confirm_enabled: true }),
    );
  });

  it("market: «Qo'shimcha raqam» — sukut o'chiq, maydon yo'q; yoqilganda raqam bilan saqlanadi", async () => {
    const user = userEvent.setup();
    renderView(makeUser("market"), "admin");

    const toggle = screen.getByRole("switch", { name: "Qo'shimcha raqam" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByLabelText(/Telefon raqam/)).not.toBeInTheDocument();

    // Yoqish so'rov yubormaydi — avval raqam kerak.
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(mocks.updateMarketProblemPhone).not.toHaveBeenCalled();

    const input = screen.getByLabelText(/Telefon raqam/);
    await user.click(screen.getByRole("button", { name: "Saqlash" }));
    expect(await screen.findByText("To'liq raqam kiriting: +998 XX XXX XX XX")).toBeInTheDocument();
    expect(mocks.updateMarketProblemPhone).not.toHaveBeenCalled();

    await user.type(input, "935550011");
    await user.click(screen.getByRole("button", { name: "Saqlash" }));
    await waitFor(() =>
      expect(mocks.updateMarketProblemPhone).toHaveBeenCalledWith({
        id: "201",
        problem_phone_enabled: true,
        problem_phone: "+998935550011",
      }),
    );
    expect(
      await screen.findByText("«Qo'shimcha raqam» saqlandi — chekdagi «Muammo bo'lsa» qatorida shu raqam chiqadi"),
    ).toBeInTheDocument();
  });

  it("market: «Qo'shimcha raqam» — saqlanmagan yoqishni kalit bilan yopish so'rovsiz", async () => {
    const user = userEvent.setup();
    renderView(makeUser("market"), "superadmin");

    const toggle = screen.getByRole("switch", { name: "Qo'shimcha raqam" });
    await user.click(toggle);
    expect(screen.getByLabelText(/Telefon raqam/)).toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByLabelText(/Telefon raqam/)).not.toBeInTheDocument();
    expect(mocks.updateMarketProblemPhone).not.toHaveBeenCalled();
  });

  it("market: «Qo'shimcha raqam» yoqiq — raqam maydonda, almashtiriladi va o'chiriladi", async () => {
    const user = userEvent.setup();
    renderView(makeUser("market", { problem_phone_enabled: true, problem_phone: "+998935550011" }), "admin");

    const toggle = screen.getByRole("switch", { name: "Qo'shimcha raqam" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    const input = screen.getByLabelText(/Telefon raqam/);
    expect(input).toHaveValue("93 555 00 11");
    // O'zgarmagan raqam — «Saqlash» o'chiq.
    expect(screen.getByRole("button", { name: "Saqlash" })).toBeDisabled();

    await user.clear(input);
    await user.type(input, "901112233");
    await user.click(screen.getByRole("button", { name: "Saqlash" }));
    await waitFor(() =>
      expect(mocks.updateMarketProblemPhone).toHaveBeenCalledWith({
        id: "201",
        problem_phone_enabled: true,
        problem_phone: "+998901112233",
      }),
    );

    await user.click(toggle);
    await waitFor(() =>
      expect(mocks.updateMarketProblemPhone).toHaveBeenLastCalledWith({ id: "201", problem_phone_enabled: false }),
    );
    expect(
      await screen.findByText("«Qo'shimcha raqam» o'chirildi — chekda hozirgi raqam chiqadi"),
    ).toBeInTheDocument();
  });

  it("market: isbot shartlari — ro'yxatga qo'shadi va olib tashlaydi", async () => {
    const user = userEvent.setup();
    renderView(makeUser("market", { expense_proof_conditions: ["sell_any"] }), "superadmin");

    expect(screen.getByText("Rasm yoki video isbot")).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Bekor qilishda qo'shimcha xarajat isboti" }));
    await waitFor(() =>
      expect(mocks.updateMarketExpenseProof).toHaveBeenCalledWith({
        id: "201",
        expense_proof_conditions: ["sell_any", "cancel_extra_cost"],
      }),
    );

    await user.click(screen.getByRole("switch", { name: "Sotishda isbot" }));
    await waitFor(() =>
      expect(mocks.updateMarketExpenseProof).toHaveBeenLastCalledWith({ id: "201", expense_proof_conditions: [] }),
    );
  });

  it("market: «Qisman sotishda isbot» — `partly_sell` qo'shiladi va olib tashlanadi (2026-11-16)", async () => {
    const user = userEvent.setup();
    renderView(makeUser("market", { expense_proof_conditions: ["sell_extra_cost"] }), "superadmin");

    const toggle = screen.getByRole("switch", { name: "Qisman sotishda isbot" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Qisman sotuvda (soni yoki narxi kamaytirilsa) rasm yoki video majburiy")).toBeInTheDocument();
    await user.click(toggle);
    await waitFor(() =>
      expect(mocks.updateMarketExpenseProof).toHaveBeenLastCalledWith({
        id: "201",
        expense_proof_conditions: ["sell_extra_cost", "partly_sell"],
      }),
    );
  });

  it("market: «Qisman sotishda isbot» yoqilgan bo'lsa — o'chiradi", async () => {
    const user = userEvent.setup();
    renderView(makeUser("market", { expense_proof_conditions: ["partly_sell", "sell_any"] }), "superadmin");

    const toggle = screen.getByRole("switch", { name: "Qisman sotishda isbot" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await user.click(toggle);
    await waitFor(() =>
      expect(mocks.updateMarketExpenseProof).toHaveBeenLastCalledWith({ id: "201", expense_proof_conditions: ["sell_any"] }),
    );
  });

  it("kuryer: «Qo'shimcha xarajat» — `can_add_extra_cost`", async () => {
    const user = userEvent.setup();
    renderView(makeUser("courier", { can_add_extra_cost: false }), "admin");

    await user.click(screen.getByRole("switch", { name: "Qo'shimcha xarajat" }));

    await waitFor(() =>
      expect(mocks.updateUser).toHaveBeenCalledWith({ id: "201", data: { can_add_extra_cost: true } }),
    );
    expect(await screen.findByText("Qo'shimcha harajat ruxsati yoqildi")).toBeInTheDocument();
  });

  it("menejer foydalanuvchi: qo'shimcha xarajat va «Sotish / bekor qilish» (`can_sell_cancel`)", async () => {
    const user = userEvent.setup();
    renderView(makeUser("manager", { can_sell_cancel: true }), "superadmin");

    expect(screen.getByRole("switch", { name: "Qo'shimcha xarajat" })).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Sotish / bekor qilish" }));

    await waitFor(() =>
      expect(mocks.updateUser).toHaveBeenCalledWith({ id: "201", data: { can_sell_cancel: false } }),
    );
  });

  it("xato bo'lsa — backend matni xabarda", async () => {
    mocks.updateMarketAddOrder.mockRejectedValue({ response: { status: 403, data: { message: "Ruxsat yo'q" } } });
    const user = userEvent.setup();
    renderView(makeUser("market"), "superadmin");

    await user.click(screen.getByRole("switch", { name: "Buyurtma qo'shish" }));

    expect(await screen.findByText("Ruxsat yo'q")).toBeInTheDocument();
  });

  it("market sahifasida menejer kalitlarni bosolmaydi (faqat ko'radi), isbot bo'limi yo'q", () => {
    renderView(makeUser("market"), "manager");

    expect(screen.getByRole("switch", { name: "Buyurtma qo'shish" })).toBeDisabled();
    expect(screen.queryByText("Rasm yoki video isbot")).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Qo'shimcha xarajat" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Kassa qarzga ishlaydi" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Tasdiqlangan summa" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Qo'shimcha raqam" })).not.toBeInTheDocument();
  });

  it("2026-11-12: menejer o'zi yaratgan marketni ochadi — «Tahrirlash» yo'q (PATCH 403), sarlavhada menejer filiali emas, telefon", () => {
    renderView(makeUser("market"), "manager", "Urgut filiali");

    expect(screen.queryByRole("button", { name: "Tahrirlash" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Urgut filiali/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/90 315 22 41|903152241/).length).toBeGreaterThan(0);
  });

  it("menejer o'z filiali kuryerida «Tahrirlash» avvalgidek bor, sarlavhada filial", () => {
    renderView(makeUser("courier", { name: "Sherzod Alimov" }), "manager", "Urgut filiali");
    expect(screen.getByRole("button", { name: "Tahrirlash" })).toBeInTheDocument();
    expect(screen.getAllByText(/Urgut filiali/).length).toBeGreaterThan(0);
  });
});

/**
 * KQINMdeQ (ega, 2026-11-17): menejer o'z filialidagi xodimlarni tahrirlaydi — huquq backend'da hozirgi filial
 * bo'yicha (`created_by` emas), tafsilotda `can_manage`. Maydon kelmasa — zaxira qoida (market va boshqa menejer).
 */
describe("UserDetailView — «Tahrirlash» va parol SMS `can_manage` bo'yicha (KQINMdeQ)", () => {
  const edit = { name: "Tahrirlash" };
  const resetSms = { name: "Parolni tiklash va SMS yuborish" };
  const managerState = (id = "25") =>
    ({ role: { id, role: "manager", region: null, name: "Menejer" } }) as never;
  const renderAsManager = (target: User, viewerId?: string) =>
    renderWithProviders(<UserDetailView user={target} />, { preloadedState: managerState(viewerId) });

  it("⭐ admin yaratgan kuryer (`can_manage: true`) — «Tahrirlash» va parol SMS bor", () => {
    renderAsManager(makeUser("courier", { id: "101", can_manage: true }));
    expect(screen.getByRole("button", edit)).toBeInTheDocument();
    expect(screen.getByRole("button", resetSms)).toBeInTheDocument();
  });

  it("o'z filialidagi ro'yxatchi (`can_manage: true`) — «Tahrirlash» va parol SMS bor (4-savol sukuti)", () => {
    renderAsManager(makeUser("registrator", { id: "300", can_manage: true }));
    expect(screen.getByRole("button", edit)).toBeInTheDocument();
    expect(screen.getByRole("button", resetSms)).toBeInTheDocument();
  });

  it("⭐ boshqa menejer — «Tahrirlash» yo'q (`can_manage: false` ham, maydon kelmasa ham)", () => {
    const { unmount } = renderAsManager(makeUser("manager", { id: "26", can_manage: false }));
    expect(screen.queryByRole("button", edit)).not.toBeInTheDocument();
    unmount();

    renderAsManager(makeUser("manager", { id: "26" }));
    expect(screen.queryByRole("button", edit)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", resetSms)).not.toBeInTheDocument();
  });

  it("menejer o'zini ko'radi (maydon kelmasa) — «Tahrirlash» bor, parol SMS yo'q", () => {
    renderAsManager(makeUser("manager", { id: "25" }), "25");
    expect(screen.getByRole("button", edit)).toBeInTheDocument();
    expect(screen.queryByRole("button", resetSms)).not.toBeInTheDocument();
  });

  it("⭐ market (o'zi yaratgan) — «Tahrirlash» yo'q (`can_manage: false` ham, maydon kelmasa ham)", () => {
    const { unmount } = renderAsManager(makeUser("market", { can_manage: false }));
    expect(screen.queryByRole("button", edit)).not.toBeInTheDocument();
    unmount();

    renderAsManager(makeUser("market"));
    expect(screen.queryByRole("button", edit)).not.toBeInTheDocument();
  });

  it("⭐ `can_manage: false` kuryer (masalan, boshqa filialga o'tkazilgan) — «Tahrirlash» ham, parol SMS ham yo'q", () => {
    renderAsManager(makeUser("courier", { id: "263", can_manage: false }));
    expect(screen.queryByRole("button", edit)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", resetSms)).not.toBeInTheDocument();
  });

  it("admin → boshqa admin (`can_manage: false`) — «Tahrirlash» yo'q; maydon kelmasa — avvalgidek bor", () => {
    const adminState = { role: { id: "2", role: "admin", region: null, name: "Admin" } } as never;
    const { unmount } = renderWithProviders(<UserDetailView user={makeUser("admin", { id: "9", can_manage: false })} />, {
      preloadedState: adminState,
    });
    expect(screen.queryByRole("button", edit)).not.toBeInTheDocument();
    unmount();

    renderWithProviders(<UserDetailView user={makeUser("admin", { id: "9" })} />, { preloadedState: adminState });
    expect(screen.getByRole("button", edit)).toBeInTheDocument();
  });

  it("«Ruxsatlar» da «Guruhda mijoz ismi va telefoni» kaliti yo'q — u «Telegram guruhi» kartasiga ko'chdi (TG-B S3)", () => {
    renderView(makeUser("market"), "superadmin");
    const permissions = screen.getByRole("region", { name: "Ruxsatlar" });
    expect(within(permissions).queryByRole("switch", { name: "Guruhda mijoz ismi va telefoni" })).not.toBeInTheDocument();
  });
});

describe("UserDetailView — «Telegram guruhi» kartasi (TG-B, `*-users-detail-telegram`)", () => {
  it.each(["superadmin", "admin"])("%s: market tafsilotida karta (`staff` rejimi, shu market bilan)", (role) => {
    renderView(makeUser("market"), role);
    const card = screen.getByRole("region", { name: "Telegram guruhi" });
    expect(card).toHaveAttribute("data-mode", "staff");
    expect(card).toHaveAttribute("data-market-id", "201");
    expect(screen.queryByRole("region", { name: "Telegram token" })).not.toBeInTheDocument();
  });

  it.each(["manager", "registrator"])("%s market tafsilotida kartani ham, PII kalitini ham ko'rmaydi (maket)", (role) => {
    renderView(makeUser("market"), role);
    expect(screen.queryByRole("region", { name: "Telegram guruhi" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Guruhda mijoz ismi va telefoni" })).not.toBeInTheDocument();
  });

  it.each<UserRole>(["courier", "manager", "customer"])("%s foydalanuvchida karta yo'q", (role) => {
    renderView(makeUser(role), "superadmin");
    expect(screen.queryByRole("region", { name: "Telegram guruhi" })).not.toBeInTheDocument();
  });
});

describe("UserDetailView — «Xizmat viloyatlari» kartasi (ega qarori 2026-11-15)", () => {
  it.each(["superadmin", "admin"])("%s: kuryer tafsilotida karta (shu kuryer bilan)", (role) => {
    renderView(makeUser("courier", { id: "77", name: "Ali Valiyev" }), role);
    expect(screen.getByRole("region", { name: "Xizmat viloyatlari" })).toHaveAttribute("data-courier-id", "77");
  });

  it("menejer kuryer tafsilotida kartani ko'rmaydi (backend SUPERADMIN, ADMIN)", () => {
    renderView(makeUser("courier", { id: "77" }), "manager", "Toshkent HQ");
    expect(screen.queryByRole("region", { name: "Xizmat viloyatlari" })).not.toBeInTheDocument();
  });

  it.each<UserRole>(["market", "manager", "customer"])("%s foydalanuvchida karta yo'q", (role) => {
    renderView(makeUser(role), "superadmin");
    expect(screen.queryByRole("region", { name: "Xizmat viloyatlari" })).not.toBeInTheDocument();
  });
});

describe("UserDetailView — operator «Hisob» bo'limi (B1te60bD, faqat o'qish)", () => {
  it.each(["superadmin", "admin"])("%s: market operatori tafsilotida bo'lim (shu operator va uning marketi bilan)", (role) => {
    renderView(
      makeUser("market_operator", { id: "41", name: "Madina Xoliqova", market: { id: "1", name: "Baraka Shop" } }),
      role,
    );
    const section = screen.getByRole("region", { name: "Operator hisobi" });
    expect(section).toHaveAttribute("data-operator-id", "41");
    expect(section).toHaveAttribute("data-market", "Baraka Shop");
  });

  it("menejer operator tafsilotida bo'limni ko'rmaydi (ega: faqat superadmin va admin)", () => {
    renderView(makeUser("market_operator", { id: "41" }), "manager", "Toshkent HQ");
    expect(screen.queryByRole("region", { name: "Operator hisobi" })).not.toBeInTheDocument();
  });

  it.each<UserRole>(["market", "courier", "manager", "customer", "registrator"])("%s foydalanuvchida bo'lim yo'q", (role) => {
    renderView(makeUser(role), "superadmin");
    expect(screen.queryByRole("region", { name: "Operator hisobi" })).not.toBeInTheDocument();
  });
});

describe("UserDetailView — maosh (ega 2026-12-07)", () => {
  /** `hired_at` — `GET /users/:id` ning yangi maydoni (migratsiya 279). */
  const staff = (role: UserRole, overrides: Partial<User> = {}) =>
    makeUser(role, { salary: 3000000, payment_day: "10", ...overrides });
  const valueOf = (region: HTMLElement, label: string) => within(region).getByText(label).nextElementSibling;

  it.each<UserRole>(["admin", "manager", "registrator", "logist", "courier", "superadmin"])(
    "%s: «Profil ma'lumotlari»da «Ishga kirgan sana»",
    (role) => {
      renderView(staff(role, { hired_at: "2026-01-10" }), "superadmin");
      const profile = screen.getByRole("region", { name: "Profil ma'lumotlari" });
      expect(valueOf(profile, "Ishga kirgan sana")).toHaveTextContent("10.01.2026");
    },
  );

  it("`hired_at` yo'q yoki `null` — qator yo'q", () => {
    const { unmount } = renderView(staff("registrator", { hired_at: null }), "superadmin");
    expect(screen.getByRole("region", { name: "Profil ma'lumotlari" })).not.toHaveTextContent("Ishga kirgan sana");
    unmount();

    renderView(staff("logist"), "admin");
    expect(screen.queryByText("Ishga kirgan sana")).not.toBeInTheDocument();
  });

  it("ru / en: «Ishga kirgan sana» tarjima qilingan", async () => {
    for (const [language, label] of [
      ["ru", "Дата приёма на работу"],
      ["en", "Hire date"],
    ] as const) {
      await i18n.changeLanguage(language);
      try {
        const { unmount } = renderView(staff("manager", { hired_at: "2026-03-02" }), "superadmin");
        expect(await screen.findByText(label)).toBeInTheDocument();
        unmount();
      } finally {
        await i18n.changeLanguage("uz");
      }
    }
  });

  it("kuryer: maosh > 0 — maosh va to'lov kuni; maoshsiz — maosh va to'lov kuni yo'q (faqat tarif)", () => {
    const { unmount } = renderView(makeUser("courier", { salary: 2500000, payment_day: "5" }), "superadmin");
    const profile = screen.getByRole("region", { name: "Profil ma'lumotlari" });
    expect(valueOf(profile, "Oylik maosh")).toHaveTextContent("2 500 000 so'm");
    expect(valueOf(profile, "To'lov kuni")).toHaveTextContent("Har oyning 5-kuni");
    unmount();

    renderView(makeUser("courier", { salary: 0, payment_day: "5" }), "superadmin");
    expect(screen.queryByRole("region", { name: "Profil ma'lumotlari" })).not.toBeInTheDocument();
    expect(screen.queryByText("Har oyning 5-kuni")).not.toBeInTheDocument();
  });

  it.each<[string, UserRole, boolean]>([
    ["superadmin", "courier", true],
    ["superadmin", "admin", true],
    ["admin", "registrator", true],
    ["admin", "superadmin", true],
    ["manager", "courier", true],
    ["manager", "logist", true],
    ["registrator", "courier", false],
    ["logist", "manager", false],
    ["courier", "courier", false],
    ["superadmin", "market", false],
    ["superadmin", "market_operator", false],
    ["superadmin", "customer", false],
  ])("«Maosh hisobi»: %s → %s — %s", (viewer, target, visible) => {
    renderView(makeUser(target, { id: "263" }), viewer);
    const section = screen.queryByRole("region", { name: "Maosh hisobi" });
    if (!visible) {
      expect(section).not.toBeInTheDocument();
      return;
    }
    expect(section).toHaveAttribute("data-user-id", "263");
    expect(section).toHaveAttribute("data-user-role", target);
    expect(section).toHaveAttribute("data-viewer-role", viewer);
    expect(section).toHaveAttribute("data-self", "false");
  });

  it("xodim o'z sahifasida (ro'yxatchi) — bo'lim bor, `isSelf`", () => {
    renderWithProviders(<UserDetailView user={makeUser("registrator", { id: "91" })} />, {
      preloadedState: { role: { id: "91", role: "registrator", region: null, name: "Kamola" } } as never,
    });
    expect(screen.getByRole("region", { name: "Maosh hisobi" })).toHaveAttribute("data-self", "true");
  });
});

describe("UserDetailView — mijoz", () => {
  it("buyurtmalar jadvali (maket yo'q — eng yaqini `superadmin-users-detail`)", () => {
    renderView(
      makeUser("customer", {
        name: "Gulnora Ismoilova",
        username: "",
        orders: [
          {
            id: "10225",
            market_id: "5",
            customer_id: "201",
            product_quantity: 2,
            where_deliver: "home",
            total_price: 245000,
            to_be_paid: 245000,
            paid_amount: 0,
            status: "sold",
            comment: null,
            district_id: "1",
            region_id: "1",
            createdAt: "2026-10-06T09:30:00.000Z",
            updatedAt: "2026-10-06T09:30:00.000Z",
          },
        ],
      }),
      "superadmin",
    );

    expect(screen.getByText("Mijoz")).toBeInTheDocument();
    const orders = screen.getByRole("table", { name: "Mijoz buyurtmalari" });
    expect(orders).toHaveTextContent("№10225");
    expect(orders).toHaveTextContent("2 ta mahsulot");
    expect(orders).toHaveTextContent("245 000 so'm");
    // Klaviatura uchun: buyurtma raqami — tahrirlash sahifasiga havola (qatorni bosish faqat sichqoncha uchun).
    expect(within(orders).getByRole("link", { name: "№10225" })).toHaveAttribute("href", "/new-orders/5/edit/10225");
  });
});

describe("UserDetailView — FY-1: «AI narxi» va logist maoshi", () => {
  it("market «Tarif» kartasida «AI narxi (1 buyurtma)» — belgilangan qiymat (maket `superadmin-users-edit-market-ai`)", () => {
    renderView(makeUser("market", { ai_price_per_order: 250 }), "superadmin");

    const tariff = screen.getByRole("region", { name: "Tarif" });
    expect(within(tariff).getByText("AI narxi (1 buyurtma)")).toBeInTheDocument();
    expect(tariff).toHaveTextContent("250 so'm");
  });

  it("AI narxi 0 — «0 so'm» (bepul); admin ham ko'radi", () => {
    renderView(makeUser("market", { ai_price_per_order: "0.00" }), "admin");

    const tariff = screen.getByRole("region", { name: "Tarif" });
    expect(within(tariff).getByText("AI narxi (1 buyurtma)").nextElementSibling).toHaveTextContent("0 so'm");
  });

  it("AI narxi `null` / yo'q — qator yo'q, sukut narx (300) ko'rsatilmaydi (FY-S5)", () => {
    const { unmount } = renderView(makeUser("market", { ai_price_per_order: null }), "superadmin");
    expect(screen.queryByText("AI narxi (1 buyurtma)")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Tarif" })).not.toHaveTextContent("300");
    unmount();

    renderView(makeUser("market"), "superadmin");
    expect(screen.queryByText("AI narxi (1 buyurtma)")).not.toBeInTheDocument();
  });

  it("menejer marketni ko'rsa — «AI narxi» qatori yo'q (tahrirda ham yashirin)", () => {
    renderView(makeUser("market", { ai_price_per_order: 250 }), "manager", "Urgut filiali");

    expect(screen.queryByText("AI narxi (1 buyurtma)")).not.toBeInTheDocument();
  });

  it("logist — «Profil ma'lumotlari»da maosh va to'lov kuni (maosh 0 bo'lsa ham qator bor)", () => {
    const { unmount } = renderView(
      makeUser("logist", { name: "Dilshod Karimov", salary: 3000000, payment_day: "10" }),
      "superadmin",
    );
    const profile = screen.getByRole("region", { name: "Profil ma'lumotlari" });
    expect(profile).toHaveTextContent("3 000 000 so'm");
    expect(profile).toHaveTextContent("Har oyning 10-kuni");
    unmount();

    renderView(makeUser("logist", { name: "Dilshod Karimov", salary: 0 }), "admin");
    expect(screen.getByRole("region", { name: "Profil ma'lumotlari" })).toHaveTextContent("0 so'm");
  });
});

describe("UserDetailView — CS-C: market yorliqlari «Uyga / Markazga standart narx» (maket `superadmin-users-detail`)", () => {
  const valueOf = (region: HTMLElement, label: string) => within(region).getByText(label).nextElementSibling;

  it.each(["superadmin", "admin"])("%s: market «Tarif» kartasida standart narx yorliqlari va summalari", (viewerRole) => {
    renderView(makeUser("market"), viewerRole);

    const tariff = screen.getByRole("region", { name: "Tarif" });
    expect(valueOf(tariff, "Asosiy tarif")).toHaveTextContent("Uygacha");
    expect(valueOf(tariff, "Uyga standart narx")).toHaveTextContent("35 000 so'm");
    expect(valueOf(tariff, "Markazga standart narx")).toHaveTextContent("25 000 so'm");
    expect(tariff).not.toHaveTextContent("Uyga tarif");
    expect(tariff).not.toHaveTextContent("Markazga tarif");
    // «Vazn va hajm bo'yicha narx» — backend maydoni yo'q (DAqXPeSy), chizilmaydi.
    expect(screen.queryByText("Vazn va hajm bo'yicha narx")).not.toBeInTheDocument();
  });

  it("menejer market sahifasida ham yangi yorliqlarni ko'radi", () => {
    renderView(makeUser("market"), "manager", "Urgut filiali");

    const tariff = screen.getByRole("region", { name: "Tarif" });
    expect(valueOf(tariff, "Uyga standart narx")).toHaveTextContent("35 000 so'm");
    expect(valueOf(tariff, "Markazga standart narx")).toHaveTextContent("25 000 so'm");
  });

  it("kuryer va menejer (tarifli) — eski «Uyga tarif» / «Markazga tarif» o'zgarmaydi", () => {
    const { unmount } = renderView(makeUser("courier", { name: "Sherzod Alimov" }), "superadmin");
    let tariff = screen.getByRole("region", { name: "Tarif" });
    expect(valueOf(tariff, "Uyga tarif")).toHaveTextContent("35 000 so'm");
    expect(valueOf(tariff, "Markazga tarif")).toHaveTextContent("25 000 so'm");
    expect(tariff).not.toHaveTextContent("standart narx");
    unmount();

    renderView(makeUser("manager", { name: "Aziz Karimov" }), "superadmin");
    tariff = screen.getByRole("region", { name: "Tarif" });
    expect(within(tariff).getByText("Uyga tarif")).toBeInTheDocument();
    expect(tariff).not.toHaveTextContent("standart narx");
  });

  it.each([
    ["ru", "Тариф", "Стандартная цена до дома", "Стандартная цена до центра"],
    ["en", "Tariff", "Standard price to the door", "Standard price to the centre"],
  ])("%s: market yorliqlari tarjima qilingan", async (language, title, home, center) => {
    await i18n.changeLanguage(language);
    try {
      renderView(makeUser("market"), "superadmin");
      const tariff = screen.getByRole("region", { name: title });
      expect(within(tariff).getByText(home)).toBeInTheDocument();
      expect(within(tariff).getByText(center)).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("uz");
    }
  });
});

describe("UserDetailView — «Telegram kassir yordamchisi» (`bot_cashier_enabled`, ega 2026-12-07)", () => {
  const SWITCH = "Telegram kassir yordamchisi";
  const NOTE = "Telegram ulanmagan — xodim profilidan ulashi kerak";

  beforeEach(() => {
    Object.values(mocks).forEach((fn) => fn.mockReset().mockResolvedValue({ statusCode: 200 }));
  });

  it("⭐ superadmin → admin: kalit bu yerda yo'q («AI yordamchi → Kirish huquqi» dagi bitta kalit, ega 2026-12-19)", () => {
    renderView(makeUser("admin", { bot_cashier_enabled: true, telegram_linked: false }), "superadmin");
    expect(screen.queryByRole("switch", { name: SWITCH })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Ruxsatlar" })).not.toBeInTheDocument();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it("superadmin → superadmin: «Ruxsatlar» da kalit, izoh bilan; maydon kelmasa o'chiq; bosilsa `true` saqlanadi", async () => {
    const user = userEvent.setup();
    renderView(makeUser("superadmin", { name: "Aziz Admin" }), "superadmin");

    const permissions = screen.getByRole("region", { name: "Ruxsatlar" });
    const toggle = within(permissions).getByRole("switch", { name: SWITCH });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).toHaveAccessibleDescription(
      "Botga xarajat/to'lov yozsa yoki chek rasmini tashlasa, AI tushunib tasdiqlashga ko'rsatadi; kassaga faqat tasdiqdan keyin yoziladi.",
    );

    await user.click(toggle);

    await waitFor(() =>
      expect(mocks.updateUser).toHaveBeenCalledWith({ id: "201", data: { bot_cashier_enabled: true } }),
    );
    expect(mocks.updateUser).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Telegram kassir yordamchisi yoqildi")).toBeInTheDocument();
  });

  it("superadmin → superadmin (yoqiq): kalit yoqiq, bosilsa `false` saqlanadi", async () => {
    const user = userEvent.setup();
    renderView(makeUser("superadmin", { bot_cashier_enabled: true }), "superadmin");

    const toggle = screen.getByRole("switch", { name: SWITCH });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await user.click(toggle);

    await waitFor(() =>
      expect(mocks.updateUser).toHaveBeenCalledWith({ id: "201", data: { bot_cashier_enabled: false } }),
    );
    expect(await screen.findByText("Telegram kassir yordamchisi o'chirildi")).toBeInTheDocument();
  });

  it.each(["admin", "manager", "registrator"])("%s ko'ruvchi superadmin tafsilotida kalitni ko'rmaydi (faqat superadmin)", (role) => {
    renderView(makeUser("superadmin", { bot_cashier_enabled: true }), role);
    expect(screen.queryByRole("switch", { name: SWITCH })).not.toBeInTheDocument();
  });

  it.each<UserRole>(["manager", "courier", "market", "registrator", "logist", "market_operator", "customer"])(
    "superadmin %s tafsilotida kalitni ko'rmaydi (faqat superadmin xodim)",
    (role) => {
      renderView(makeUser(role), "superadmin");
      expect(screen.queryByRole("switch", { name: SWITCH })).not.toBeInTheDocument();
    },
  );

  it("superadminda boshqa kalitlar yo'q — «Ruxsatlar» da faqat shu kalit", () => {
    renderView(makeUser("superadmin"), "superadmin");
    const permissions = screen.getByRole("region", { name: "Ruxsatlar" });
    expect(within(permissions).getAllByRole("switch")).toHaveLength(1);
  });

  it("Telegram ulanmagan (`telegram_linked: false`) — kalit ostida eslatma, kalit ishlayveradi", async () => {
    const user = userEvent.setup();
    renderView(makeUser("superadmin", { telegram_linked: false }), "superadmin");

    const note = screen.getByRole("note");
    expect(note).toHaveTextContent(NOTE);
    expect(note).toHaveClass("text-warning-fg");
    const toggle = screen.getByRole("switch", { name: SWITCH });
    expect(toggle.getAttribute("aria-describedby")?.split(" ")).toContain(note.id);
    expect(toggle).toBeEnabled();

    await user.click(toggle);
    await waitFor(() =>
      expect(mocks.updateUser).toHaveBeenCalledWith({ id: "201", data: { bot_cashier_enabled: true } }),
    );
  });

  it.each([
    ["ulangan", { telegram_linked: true }],
    ["maydon kelmagan", {}],
  ] as const)("Telegram %s — eslatma yo'q", (_label, overrides) => {
    renderView(makeUser("superadmin", overrides), "superadmin");
    expect(screen.getByRole("switch", { name: SWITCH })).toBeInTheDocument();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it.each([
    [403, "Bot kassir yordamchisini faqat superadmin yoqa yoki o'chira oladi", "Telegram kassir yordamchisini faqat superadmin yoqa yoki o'chira oladi"],
    [400, "Bot kassir yordamchisi faqat admin yoki superadmin uchun", "Telegram kassir yordamchisi faqat admin yoki superadmin uchun"],
  ])("%i — tushunarli xato xabari, kalit holati o'zgarmaydi", async (status, backendMessage, shown) => {
    mocks.updateUser.mockRejectedValue({ response: { status, data: { message: backendMessage } } });
    const user = userEvent.setup();
    renderView(makeUser("superadmin"), "superadmin");

    const toggle = screen.getByRole("switch", { name: SWITCH });
    await user.click(toggle);

    expect(await screen.findByText(shown)).toBeInTheDocument();
    expect(screen.queryByText("Telegram kassir yordamchisi yoqildi")).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-checked", "false");
  });

  it("boshqa xato — backend matni (odatiy tartib)", async () => {
    mocks.updateUser.mockRejectedValue({ response: { status: 500, data: { message: "Server band" } } });
    const user = userEvent.setup();
    renderView(makeUser("superadmin"), "superadmin");

    await user.click(screen.getByRole("switch", { name: SWITCH }));

    expect(await screen.findByText("Server band")).toBeInTheDocument();
  });

  it.each([
    ["ru", "Telegram-помощник кассира", "Telegram не подключён — сотрудник должен подключить его в своём профиле"],
    ["en", "Telegram cashier assistant", "Telegram is not connected — the employee needs to connect it from their profile"],
  ])("%s: kalit va eslatma tarjima qilingan", async (language, label, note) => {
    await i18n.changeLanguage(language);
    try {
      renderView(makeUser("superadmin", { telegram_linked: false }), "superadmin");
      expect(screen.getByRole("switch", { name: label })).toBeInTheDocument();
      expect(screen.getByRole("note")).toHaveTextContent(note);
    } finally {
      await i18n.changeLanguage("uz");
    }
  });
});
