import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CourierOrders from "./index";
import { renderWithProviders } from "../../../../test/test-utils";
import { api } from "../../../../shared/api/api";
import { getActiveScanTarget } from "../../../../shared/lib/scanner/scanTargets";
import { PHONE_QUERY } from "../../../../shared/ui/primitives/date/useIsPhone";
import {
  clearPendingExtraCostApproval,
  recordPendingExtraCostApproval,
} from "../../../../entities/orders/extraCostApproval";

/**
 * Kuryer «Buyurtmalar» — dizayn v2 (maketlar `courier-orders-pending` · `-all` · `-cancelled` ·
 * `-tab-switcher-open`): tablar → so'rov holati, qidiruv va sana → API parametrlari, bekor
 * qilinganlarda tanlov paneli, telefonda kartalar va pastki yuborish paneli, qatordagi amallar.
 */

const COURIER_ID = "56";

type Row = Record<string, unknown> & { id: string };

const order = (id: string, name: string, over: Record<string, unknown> = {}): Row => ({
  id,
  created_at: "2026-10-01T08:00:00.000Z",
  status: "waiting",
  total_price: 150000,
  where_deliver: "center",
  product_quantity: 1,
  market: { name: "Baraka Shop" },
  customer: { name, phone_number: "+998902146631" },
  district: { name: "Qibray tumani" },
  region: { name: "Toshkent vil." },
  items: [],
  holder_type: "COURIER",
  holder_courier_id: COURIER_ID,
  ...over,
});

const state: {
  rows: Row[];
  total?: number;
  isLoading: boolean;
  /** Shu parametrlar uchun javob hali kelmagan (masalan 2-sahifa yuklanmoqda). */
  loadingWhen?: (params: Record<string, unknown>) => boolean;
  /** Javobdagi `page` — so'rovdagi sahifa (sukut 1). */
  echoPage?: boolean;
  calls: Array<Record<string, unknown>>;
} = { rows: [], isLoading: false, calls: [] };

const sendToPost = vi.fn();
/** `GET post/cancel/unsent-count`: son; `null` — olib bo'lmadi (tab soni), `undefined` — hali kelmadi. */
const unsent = vi.hoisted(() => ({ count: null as number | null | undefined }));
vi.mock("../../../../entities/order/api/unsentCancelledCount", () => ({
  useUnsentCancelledCount: ({ enabled }: { enabled: boolean }) => (enabled ? unsent.count : undefined),
}));
const idle = { mutate: vi.fn(), isPending: false };

vi.mock("../../../../entities/orders", () => ({
  useOrders: () => ({
    useGetOrderCourier: (params: Record<string, unknown>) => {
      state.calls.push(params);
      return state.isLoading || state.loadingWhen?.(params)
        ? { data: undefined, isLoading: true, isFetching: true, isPending: true }
        : {
            data: {
              data: state.rows,
              total: state.total ?? state.rows.length,
              page: state.echoPage ? params.page : 1,
              limit: 10,
            },
            isLoading: false,
          };
    },
    useGetCourierOrderCounts: () => ({ data: undefined }),
    SellOrder: idle,
    PartlySellOrder: idle,
    RollbackOrder: idle,
    CancelOrder: idle,
    SendToPost: { mutateAsync: sendToPost, isPending: false },
  }),
}));

const LocationProbe = () => {
  const location = useLocation();
  return <output data-testid="location">{location.search}</output>;
};

const courierState = {
  role: { id: COURIER_ID, role: "courier", region: null, name: "Kuryer" },
} as never;

const hqCourierState = {
  ...(courierState as object),
  user: {
    user: { id: COURIER_ID, role: "courier", branch: { id: "1", type: "HQ" } },
    isAuthenticated: true,
    accessToken: null,
    loading: false,
    isAppInitializing: false,
    error: null,
  },
} as never;

const renderPage = (route = "/orders?status=waiting", preloadedState = courierState) =>
  renderWithProviders(
    <>
      <CourierOrders />
      <LocationProbe />
    </>,
    { route, preloadedState },
  );

const lastCall = () => state.calls.at(-1) ?? {};
const search = () => new URLSearchParams(screen.getByTestId("location").textContent ?? "");

const mockPhone = (matches: boolean) => {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: matches && query === PHONE_QUERY,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
};

beforeEach(() => {
  state.rows = [];
  state.total = undefined;
  state.isLoading = false;
  state.loadingWhen = undefined;
  state.echoPage = false;
  state.calls = [];
  sendToPost.mockReset().mockResolvedValue({ postId: "900", sentCount: 2, alreadySentCount: 0, skipped: [], failed: [] });
  unsent.count = null;
});

describe("Kuryer buyurtmalari — sarlavha, tablar va so'rov (v2)", () => {
  it("sarlavha «Buyurtmalar», izohda API jami soni; tablar maketdagidek", () => {
    state.rows = [order("1001", "Laylo Hasanova")];
    state.total = 7;
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Buyurtmalar" })).toBeInTheDocument();
    expect(screen.getByText("Jami 7 ta buyurtma")).toBeInTheDocument();
    const tablist = screen.getByRole("tablist", { name: "Holat bo'yicha" });
    expect(within(tablist).getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Kutilayotgan",
      "Barchasi",
      "Bekor qilingan",
    ]);
    expect(screen.getByRole("tab", { name: "Kutilayotgan" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Kutilayotgan buyurtmalar" })).toBeInTheDocument();
  });

  it("tab almashsa so'rov holati darhol o'zgaradi va URL yangilanadi", async () => {
    const user = userEvent.setup();
    state.rows = [order("1001", "Laylo Hasanova")];
    renderPage();
    expect(lastCall()).toMatchObject({ status: "waiting", page: 1, limit: 10 });

    await user.click(screen.getByRole("tab", { name: "Barchasi" }));
    expect(lastCall()).not.toHaveProperty("status");
    expect(search().get("status")).toBe("all");

    await user.click(screen.getByRole("tab", { name: "Bekor qilingan" }));
    expect(lastCall()).toMatchObject({ status: "cancelled" });
    expect(search().get("status")).toBe("cancelled");
  });

  it("qidiruv: Enter darhol, yozish 600 ms dan keyin — `search` va 1-sahifa", async () => {
    const user = userEvent.setup();
    state.rows = [order("1001", "Laylo Hasanova")];
    renderPage("/orders?status=waiting&page=3");

    const input = screen.getByRole("searchbox", { name: "Buyurtmalarni ism, telefon yoki raqam bo'yicha qidirish" });
    await user.type(input, "Laylo{Enter}");
    expect(lastCall()).toMatchObject({ search: "Laylo", page: 1 });
    expect(search().get("orderSearch")).toBe("Laylo");

    await user.clear(input);
    await user.type(input, "9021");
    await waitFor(() => expect(lastCall()).toMatchObject({ search: "9021" }), { timeout: 2000 });
  });

  it("rwAy8Qyk / FoCaUF10: «#EL-100081» bilan qidiruv — so'rovga kanonik «EL-100081» (backend faqat ID bo'yicha)", () => {
    renderPage("/orders?status=waiting&orderSearch=%23EL-100081");
    expect(lastCall()).toMatchObject({ search: "EL-100081" });
  });

  it("PIJN1lGp: botning eski havolasi `?search=EL-…` — `orderSearch` ga ko'chadi va so'rovga ketadi", async () => {
    renderPage("/orders?status=waiting&search=EL-100081");
    expect(lastCall()).toMatchObject({ search: "EL-100081" });
    await waitFor(() => expect(search().get("orderSearch")).toBe("EL-100081"));
    expect(search().get("search")).toBeNull();
    expect(search().get("status")).toBe("waiting");
  });

  it("sana oralig'i URL'dan `startDate` / `endDate` bo'lib ketadi; bekor qilinganlarda qidiruv va sana yuborilmaydi", async () => {
    const user = userEvent.setup();
    state.rows = [order("1001", "Laylo Hasanova", { status: "cancelled" })];
    renderPage("/orders?status=waiting&startDay=2026-10-01&endDay=2026-10-08&orderSearch=Laylo");
    expect(lastCall()).toMatchObject({ startDate: "2026-10-01", endDate: "2026-10-08", search: "Laylo" });

    await user.click(screen.getByRole("tab", { name: "Bekor qilingan" }));
    expect(lastCall()).toMatchObject({ status: "cancelled" });
    expect(lastCall()).not.toHaveProperty("search");
    expect(lastCall()).not.toHaveProperty("startDate");
    // Maketda bu tabda qidiruv yo'q — skaner bloki.
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getByRole("region", { name: "Skanerlash" })).toHaveTextContent("Skaner bilan tanlash");
  });

  it("yKtzKXeM: «Yetkazish» → `where_deliver` va 1-sahifa; bekor qilinganlarda yuborilmaydi", async () => {
    const user = userEvent.setup();
    state.rows = [order("1001", "Laylo Hasanova", { status: "cancelled" })];
    renderPage("/orders?status=waiting&page=3");

    expect(lastCall()).not.toHaveProperty("where_deliver");
    await user.click(screen.getByRole("combobox", { name: "Yetkazish turi" }));
    await user.click(screen.getByRole("option", { name: "Markazgacha" }));
    expect(lastCall()).toMatchObject({ where_deliver: "center", page: 1 });
    expect(search().get("where_deliver")).toBe("center");

    await user.click(screen.getByRole("tab", { name: "Bekor qilingan" }));
    expect(lastCall()).toMatchObject({ status: "cancelled" });
    expect(lastCall()).not.toHaveProperty("where_deliver");
    expect(screen.queryByRole("combobox", { name: "Yetkazish turi" })).toBeNull();
  });

  it("ega 2026-12-18: «Pul holati» chiplari faqat «Barchasi» tabida → `cash_handover` va 1-sahifa", async () => {
    const user = userEvent.setup();
    renderPage("/orders?status=waiting&cash_handover=open");
    // «Kutilmoqda» da sotilgan buyurtma yo'q — chiplar yo'q, URL'dagi qiymat ham ketmaydi.
    expect(screen.queryByRole("group", { name: "Pul holati" })).toBeNull();
    expect(lastCall()).not.toHaveProperty("cash_handover");

    await user.click(screen.getByRole("tab", { name: "Barchasi" }));
    expect(lastCall()).toMatchObject({ cash_handover: "open" });
    expect(screen.getByRole("button", { name: "Topshirilmagan" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Topshirilgan" }));
    expect(lastCall()).toMatchObject({ cash_handover: "handed", page: 1 });
    expect(search().get("cash_handover")).toBe("handed");

    await user.click(screen.getByRole("button", { name: "Barchasi" }));
    expect(lastCall()).not.toHaveProperty("cash_handover");
    expect(search().get("cash_handover")).toBeNull();

    await user.click(screen.getByRole("tab", { name: "Bekor qilingan" }));
    expect(screen.queryByRole("group", { name: "Pul holati" })).toBeNull();
  });

  it("ega 2026-12-18: telefonda ham «Pul holati» chiplari bor (kuryer asosan telefonda)", () => {
    const restore = mockPhone(true);
    try {
      renderPage("/orders?status=all&cash_handover=partial");
      expect(screen.getByRole("group", { name: "Pul holati" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Qisman topshirilgan" })).toHaveAttribute("aria-pressed", "true");
      expect(lastCall()).toMatchObject({ cash_handover: "partial" });
    } finally {
      restore();
    }
  });

  it("yKtzKXeM: URL'dagi yaroqsiz «Yetkazish» API'ga ketmaydi va filtr hisoblanmaydi", () => {
    renderPage("/orders?status=waiting&where_deliver=xyz");
    expect(lastCall()).not.toHaveProperty("where_deliver");
    expect(screen.getByRole("combobox", { name: "Yetkazish turi" })).toHaveTextContent("Yetkazish: barchasi");
    expect(screen.queryByText("Buyurtmalar topilmadi")).toBeNull();
  });

  it("filtr natija bermasa — «Buyurtmalar topilmadi» va «Filtrlarni tozalash» URL'ni tozalaydi", async () => {
    const user = userEvent.setup();
    renderPage("/orders?status=waiting&orderSearch=zzz&startDay=2026-10-01&endDay=2026-10-08&where_deliver=center");

    expect(screen.getByText("Buyurtmalar topilmadi")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Filtrlarni tozalash" }));
    expect(search().get("orderSearch")).toBeNull();
    expect(search().get("startDay")).toBeNull();
    expect(search().get("where_deliver")).toBeNull();
    expect(search().get("status")).toBe("waiting");
  });

  it("yKtzKXeM: faqat «Yetkazish» bo'yicha bo'sh natija ham «Filtrlarni tozalash» beradi", () => {
    renderPage("/orders?status=waiting&where_deliver=address");
    expect(screen.getByText("Buyurtmalar topilmadi")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filtrlarni tozalash" })).toBeInTheDocument();
  });

  it("sahifa almashganda yangi javob kelguncha sahifalash va «Jami N» turadi, fokus bosilgan tugmada qoladi", async () => {
    const user = userEvent.setup();
    state.rows = [order("1001", "Laylo Hasanova")];
    state.total = 24;
    state.loadingWhen = (params) => params.page === 2;
    renderPage();

    const pages = screen.getByRole("navigation", { name: "Sahifalar" });
    const second = within(pages).getByRole("button", { name: "2" });
    second.focus();
    await user.keyboard("{Enter}");

    expect(lastCall()).toMatchObject({ page: 2 });
    expect(search().get("page")).toBe("2");
    // Oldingi javob turibdi: sarlavha soni skeletga almashmaydi, sahifalash o'chmaydi.
    expect(screen.getByText("Jami 24 ta buyurtma")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Sahifalar" })).toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
    expect(screen.getByRole("navigation", { name: "Sahifalar" })).toContainElement(document.activeElement as HTMLElement);
  });

  it("tab almashsa eski tab javobi ko'rsatilmaydi — sarlavhada skelet", async () => {
    const user = userEvent.setup();
    state.rows = [order("1001", "Laylo Hasanova")];
    state.total = 7;
    state.loadingWhen = (params) => params.status === undefined;
    renderPage();
    expect(screen.getByText("Jami 7 ta buyurtma")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Barchasi" }));
    expect(screen.queryByText(/^Jami/)).toBeNull();
    expect(screen.queryByText("Laylo Hasanova")).toBeNull();
  });

  it("filtrsiz bo'sh ro'yxat — avvalgi matn", () => {
    renderPage();
    expect(screen.getByText("Buyurtmalar mavjud emas")).toBeInTheDocument();
  });
});

describe("Kuryer buyurtmalari — jadval qatori (v2)", () => {
  it("ustunlar, № havolasi, telefon — qo'ng'iroq havolasi, yetkazish va holat badge'i", () => {
    state.rows = [order("1001", "Laylo Hasanova", { where_deliver: "address", status: "on the road" })];
    renderPage();

    const table = screen.getByRole("table", { name: "Kutilayotgan buyurtmalar" });
    expect(within(table).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "Buyurtma",
      "Mijoz",
      "Tuman / viloyat",
      "Market",
      "Holat",
      "Yetkazish",
      "Summa",
      "Amallar",
    ]);
    const row = screen.getByText("Laylo Hasanova").closest("tr")!;
    expect(within(row).getByRole("link", { name: "№1001" })).toHaveAttribute("href", expect.stringMatching(/edit\/1001$/));
    expect(
      within(row).getByRole("link", { name: "Laylo Hasanovaga qo'ng'iroq qilish, +998 90 214 66 31" }),
    ).toHaveAttribute("href", "tel:+998902146631");
    expect(within(row).getByText("Uygacha")).toBeInTheDocument();
    expect(within(row).getByText("Yo'lda")).toBeInTheDocument();
    expect(within(row).getByText("Toshkent vil.")).toBeInTheDocument();
  });

  it("⭐ 12-04: pochtada topilmagan (qaytarish so'ralgan) — «Kutilayotgan»da belgi bilan, Sotish va Bekor qilish bor", () => {
    state.rows = [
      order("1001", "Topilmagan mijoz", { status: "waiting", return_requested: true, holder_type: "COURIER" }),
      order("1002", "Oddiy mijoz", { status: "waiting" }),
    ];
    renderPage();

    const requested = screen.getByText("Topilmagan mijoz").closest("tr")!;
    expect(within(requested).getByTestId("return-requested-badge")).toHaveTextContent("Qaytarish so'ralgan");
    expect(within(requested).getByRole("button", { name: "№1001 ni sotish" })).toBeEnabled();
    expect(within(requested).getByRole("button", { name: "№1001 ni bekor qilish" })).toBeEnabled();

    const plain = screen.getByText("Oddiy mijoz").closest("tr")!;
    expect(within(plain).queryByTestId("return-requested-badge")).toBeNull();
  });

  it("«Barchasi»: faol — Sotish + Bekor qilish, sotilgan — Qayta tiklash, to'langan — «Amal yo'q»", async () => {
    const user = userEvent.setup();
    state.rows = [
      order("1001", "Faol mijoz"),
      order("1002", "Sotilgan mijoz", { status: "sold" }),
      order("1003", "To'langan mijoz", { status: "paid" }),
    ];
    renderPage();
    await user.click(screen.getByRole("tab", { name: "Barchasi" }));

    const active = screen.getByText("Faol mijoz").closest("tr")!;
    expect(within(active).getByRole("button", { name: "№1001 ni sotish" })).toHaveTextContent("Sotish");
    expect(within(active).getByRole("button", { name: "№1001 ni bekor qilish" })).toBeInTheDocument();

    const sold = screen.getByText("Sotilgan mijoz").closest("tr")!;
    const restore = within(sold).getByRole("button", { name: "№1002 ni kutilayotgan holatga qayta tiklash" });
    expect(restore).toHaveAttribute("title", "Kutilmoqda holatiga qaytarish");

    const paid = screen.getByText("To'langan mijoz").closest("tr")!;
    expect(within(paid).queryAllByRole("button", { name: /sotish|bekor qilish|qayta tiklash/ })).toHaveLength(0);
    expect(within(paid).getByText("Amal yo'q")).toBeInTheDocument();
  });

  it("«Kutilayotgan» (`?status=sold` havolasi): sotilgan qatorda ishlamaydigan «Qayta tiklash» chizilmaydi", () => {
    state.rows = [order("1002", "Sotilgan mijoz", { status: "sold" })];
    renderPage("/orders?status=sold");

    expect(lastCall()).toMatchObject({ status: "sold" });
    const sold = screen.getByText("Sotilgan mijoz").closest("tr")!;
    expect(within(sold).queryByRole("button", { name: /qayta tiklash/ })).toBeNull();
    expect(within(sold).getByText("Amal yo'q")).toBeInTheDocument();
  });

  it("«Qayta tiklash» — maketdagi tasdiq oynasi ochiladi", async () => {
    const user = userEvent.setup();
    state.rows = [order("1002", "Sotilgan mijoz", { status: "sold" })];
    renderPage();
    await user.click(screen.getByRole("tab", { name: "Barchasi" }));
    await user.click(screen.getByRole("button", { name: "№1002 ni kutilayotgan holatga qayta tiklash" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Holatni qayta tiklash" });
    expect(within(dialog).getByRole("button", { name: "Ha, qayta tiklash" })).toBeInTheDocument();
  });

  it("saralash sahifa ichida: sukut — yangilari tepada, «Summa» bosilsa narx bo'yicha", async () => {
    const user = userEvent.setup();
    state.rows = [
      order("1001", "Eski arzon", { created_at: "2026-10-01T08:00:00.000Z", total_price: 50000 }),
      order("1002", "Yangi qimmat", { created_at: "2026-10-05T08:00:00.000Z", total_price: 900000 }),
      order("1003", "O'rta", { created_at: "2026-10-03T08:00:00.000Z", total_price: 300000 }),
    ];
    renderPage();
    const names = () =>
      screen.getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell")[1].querySelector("div")?.textContent);

    expect(screen.getByRole("columnheader", { name: /Buyurtma/ })).toHaveAttribute("aria-sort", "descending");
    expect(names()).toEqual(["Yangi qimmat", "O'rta", "Eski arzon"]);

    await user.click(screen.getByRole("button", { name: /Summa/ }));
    expect(names()).toEqual(["Eski arzon", "O'rta", "Yangi qimmat"]);
  });

  it("№ nusxalanadi — xabar «Buyurtma raqami nusxalandi»", async () => {
    const user = userEvent.setup();
    state.rows = [order("1001", "Laylo Hasanova")];
    renderPage();

    await user.click(screen.getByRole("button", { name: "№1001 raqamini nusxalash" }));
    expect(await screen.findByText("Buyurtma raqami nusxalandi")).toBeInTheDocument();
    await expect(navigator.clipboard.readText()).resolves.toBe("1001");
  });

  it("rwAy8Qyk: `order_number` bor — «№EL-100081» (havola id bo'yicha), nusxa «EL-100081»", async () => {
    const user = userEvent.setup();
    state.rows = [order("81", "Laylo Hasanova", { order_number: "EL-100081" })];
    renderPage();

    const row = screen.getAllByRole("row")[1];
    expect(within(row).getByRole("link", { name: "№EL-100081" })).toHaveAttribute("href", expect.stringMatching(/edit\/81$/));
    await user.click(screen.getByRole("button", { name: "№EL-100081 raqamini nusxalash" }));
    await expect(navigator.clipboard.readText()).resolves.toBe("EL-100081");
  });

  it("market tasdig'ini kutayotgan buyurtma — «Tasdiq kutilmoqda», maslahatda amal, summa va vaqt", () => {
    const requestedAt = new Date();
    requestedAt.setHours(10, 52, 0, 0);
    recordPendingExtraCostApproval({
      orderId: "1001",
      action: "sell",
      amount: 20000,
      requestedAt: requestedAt.toISOString(),
      orderStatus: "waiting",
    });
    try {
      state.rows = [order("1001", "Kamron Ahmedov")];
      renderPage();
      const badge = within(screen.getByText("Kamron Ahmedov").closest("tr")!).getByText("Tasdiq kutilmoqda");
      expect(badge).toHaveAttribute(
        "title",
        expect.stringMatching(/^Sotish: 20\D000 so'm qo'shimcha xarajat 10:52 da market tasdig'iga yuborilgan$/),
      );
    } finally {
      clearPendingExtraCostApproval("1001");
    }
  });

  it("GykuOz8f: belgi serverdan (`pending_extra_cost_approval`) — boshqa qurilmada yozilgan so'rov ham ko'rinadi", () => {
    const createdAt = new Date();
    createdAt.setHours(9, 15, 0, 0);
    state.rows = [
      order("1001", "Kamron Ahmedov", {
        pending_extra_cost_approval: {
          id: "ap-1",
          action: "cancel",
          amount: 7000,
          created_at: createdAt.toISOString(),
          auto_approve_at: null,
        },
      }),
      order("1002", "Laylo Hasanova", { pending_extra_cost_approval: null }),
    ];
    renderPage();

    const badge = within(screen.getByText("Kamron Ahmedov").closest("tr")!).getByText("Tasdiq kutilmoqda");
    expect(badge).toHaveAttribute(
      "title",
      expect.stringMatching(/^Bekor qilish: 7\D000 so'm qo'shimcha xarajat 09:15 da market tasdig'iga yuborilgan$/),
    );
    expect(within(screen.getByText("Laylo Hasanova").closest("tr")!).queryByText("Tasdiq kutilmoqda")).not.toBeInTheDocument();
  });

  it("GykuOz8f: server `null` desa (market rad etdi / hal qilindi) — shu qurilmadagi ishora belgini ko'rsatmaydi", () => {
    recordPendingExtraCostApproval({
      orderId: "1001",
      action: "sell",
      amount: 20000,
      requestedAt: new Date().toISOString(),
      orderStatus: "waiting",
    });
    try {
      state.rows = [order("1001", "Kamron Ahmedov", { pending_extra_cost_approval: null })];
      renderPage();
      expect(
        within(screen.getByText("Kamron Ahmedov").closest("tr")!).queryByText("Tasdiq kutilmoqda"),
      ).not.toBeInTheDocument();
    } finally {
      clearPendingExtraCostApproval("1001");
    }
  });

  it("ustun kalitlari takrorlanmaydi (eski jadvaldagi «customer»/«id» kalit ogohlantirishi yo'q)", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    state.rows = [order("1001", "Laylo Hasanova"), order("1002", "Javohir Toshmatov")];
    renderPage();
    expect(consoleError.mock.calls.flat().join(" ")).not.toMatch(/same key/i);
    consoleError.mockRestore();
  });

  it("yuklanmoqda: sarlavha izohi skelet, ro'yxat `aria-busy`", () => {
    state.isLoading = true;
    renderPage();
    expect(screen.queryByText(/^Jami/)).toBeNull();
    expect(screen.getByRole("region", { name: "Kutilayotgan buyurtmalar" }).querySelector("[aria-busy='true']")).not.toBeNull();
  });
});

describe("Kuryer buyurtmalari — bekor qilinganlarni pochtaga yuborish (v2)", () => {
  const cancelledRows = () => [
    order("2001", "Malika Yusupova", { status: "cancelled" }),
    order("2002", "Bekzod Aliyev", { status: "cancelled" }),
    order("2003", "Jo'natilgan", { status: "cancelled", transport_status: "cancelled (sent)" }),
  ];

  it("faqat jo'natilmaganlar; tanlansa panel «2 ta buyurtma tanlandi», yuborish va tanlovni bekor qilish", async () => {
    const user = userEvent.setup();
    sendToPost.mockReturnValue(new Promise(() => undefined));
    state.rows = cancelledRows();
    renderPage("/orders?status=cancelled");

    expect(screen.queryByText("Jo'natilgan")).toBeNull();
    expect(screen.queryByRole("region", { name: "Tanlangan buyurtmalar" })).toBeNull();

    await user.click(screen.getByRole("checkbox", { name: "Sahifadagi barcha bekor buyurtmalarni tanlash" }));
    const bar = screen.getByRole("region", { name: "Tanlangan buyurtmalar" });
    expect(bar).toHaveTextContent("2 ta buyurtma tanlandi");
    expect(screen.getByRole("checkbox", { name: "№2001 ni tanlash" })).toBeChecked();

    await user.click(within(bar).getByRole("button", { name: "Tanlanganlarni jo'natish — 2 ta" }));
    expect(sendToPost).toHaveBeenCalledWith(["2001", "2002"]);

    await user.click(within(bar).getByRole("button", { name: "Tanlovni bekor qilish" }));
    expect(screen.queryByRole("region", { name: "Tanlangan buyurtmalar" })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "№2001 ni tanlash" })).not.toBeChecked();
  });

  it("«Hammasini filialga jo'natish — N ta»: tanlovsiz ham, ko'p sahifada — jami son; tasdiq → `{ all: true }`", async () => {
    const user = userEvent.setup();
    state.rows = cancelledRows();
    renderPage("/orders?status=cancelled");

    await user.click(screen.getByRole("button", { name: "Hammasini filialga jo'natish — 2 ta" }));
    const dialog = await screen.findByRole("alertdialog", { name: "2 ta buyurtmani filialga jo'natish" });
    await user.click(within(dialog).getByRole("button", { name: "Hammasini jo'natish" }));
    await waitFor(() => expect(sendToPost).toHaveBeenCalledWith({ all: true }));
  });

  it("Bosh ofis kuryeri: tugma, tasdiq va natijada filial emas — Bosh ofis", async () => {
    const user = userEvent.setup();
    state.rows = cancelledRows();
    renderPage("/orders?status=cancelled", hqCourierState);

    expect(screen.getByText("Sizda 2 ta bekor buyurtma turibdi — hali Bosh ofisga jo'natilmagan.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hammasini Bosh ofisga jo'natish — 2 ta" }));
    const dialog = await screen.findByRole("alertdialog", { name: "2 ta buyurtmani Bosh ofisga jo'natish" });
    expect(dialog).toHaveTextContent("Qo'lingizdagi hamma bekor buyurtmalar");
    expect(dialog).toHaveTextContent("Posilkalarni Bosh ofisga topshiring.");
    await user.click(within(dialog).getByRole("button", { name: "Hammasini jo'natish" }));
    await waitFor(() => expect(sendToPost).toHaveBeenCalledWith({ all: true }));
    expect(await screen.findByText("2 ta buyurtma Bosh ofisga jo'natildi")).toBeInTheDocument();
  });

  it("⭐ «Hammasini …» soni — server aynan jo'natadigani (tab soni emas); hali kelmagan — tugma yo'q", async () => {
    const user = userEvent.setup();
    state.rows = cancelledRows();
    unsent.count = 5;
    const { unmount } = renderPage("/orders?status=cancelled");
    await user.click(screen.getByRole("button", { name: "Hammasini filialga jo'natish — 5 ta" }));
    expect(await screen.findByRole("alertdialog", { name: "5 ta buyurtmani filialga jo'natish" })).toBeInTheDocument();
    unmount();

    unsent.count = undefined;
    const second = renderPage("/orders?status=cancelled");
    expect(screen.queryByRole("button", { name: /^Hammasini filialga/ })).toBeNull();
    second.unmount();

    // Jo'natiladigani yo'q (hammasi jo'natilgan) — tugma ham yo'q.
    unsent.count = 0;
    renderPage("/orders?status=cancelled");
    expect(screen.queryByRole("button", { name: /^Hammasini filialga/ })).toBeNull();
  });

  it("kamera (markaziy «Skaner»): «Pochtaga yuborish» maqsadi, skan tanlaydi, ro'yxatda «Bekor qilish»", async () => {
    state.rows = cancelledRows();
    renderPage("/orders?status=cancelled");

    expect(getActiveScanTarget()).toMatchObject({
      id: "courier-orders:cancelled-to-post",
      title: "Pochtaga yuborish",
      context: "Bekor qilingan buyurtmalar · 2 ta",
      progress: { done: 0, total: 2, label: "ta tanlandi" },
      finish: { label: "Tugatish" },
    });

    act(() => {
      void getActiveScanTarget()!.onScan("2001", "camera");
    });
    expect(screen.getByRole("checkbox", { name: "№2001 ni tanlash" })).toBeChecked();
    await waitFor(() =>
      expect(getActiveScanTarget()?.list?.[0]).toMatchObject({ key: "order:2001", title: "№EL-102001 · Malika Yusupova" }),
    );
    expect(getActiveScanTarget()?.progress).toMatchObject({ done: 1, total: 2 });

    act(() => getActiveScanTarget()!.list![0].onUndo!());
    expect(screen.getByRole("checkbox", { name: "№2001 ni tanlash" })).not.toBeChecked();
  });

  it("⭐ ro'yxatdagi tokenga to'g'ri kelmagan QR — server javobidagi buyurtma (`{ data: { id } }`) bo'yicha topiladi", async () => {
    state.rows = cancelledRows();
    const get = vi.spyOn(api, "get").mockImplementation((url: string) =>
      url.includes("qr-code")
        ? Promise.resolve({ data: { statusCode: 200, data: { id: "2001", customer: { name: "Malika Yusupova" } } } })
        : Promise.reject(new Error(`kutilmagan so'rov: ${url}`)),
    );
    renderPage("/orders?status=cancelled");

    act(() => {
      void getActiveScanTarget()!.onScan("e1e1e1e1e1e1e1e1e1e1e1e1", "camera");
    });

    // Ilgari `unwrapScannedOrder` doim `{}` qaytarardi (bo'sh `resource` obyekti `??` dan o'tib ketardi) — «Topilmadi».
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "№2001 ni tanlash" })).toBeChecked());
    get.mockRestore();
  });

  it("begona QR (403 order_not_in_your_branch, #620): lokal sarlavha, «Buyurtma topilmadi» va backend matni yo'q", async () => {
    state.rows = cancelledRows();
    const get = vi.spyOn(api, "get").mockImplementation((url: string) =>
      url.includes("qr-code")
        ? Promise.reject(
            Object.assign(new Error("Forbidden"), {
              response: {
                status: 403,
                data: { statusCode: 403, message: "backend matni", data: { reason: "order_not_in_your_branch" } },
              },
            }),
          )
        : Promise.reject(new Error(`kutilmagan so'rov: ${url}`)),
    );
    renderPage("/orders?status=cancelled");

    act(() => {
      void getActiveScanTarget()!.onScan("f2f2f2f2f2f2f2f2f2f2f2f2", "camera");
    });

    expect(await screen.findByText("Bu buyurtma sizning filialingizda emas")).toBeInTheDocument();
    expect(screen.queryByText("Buyurtma topilmadi")).toBeNull();
    expect(screen.queryByText("backend matni")).toBeNull();
    get.mockRestore();
  });

  /**
   * Skan auditi 2026-11-23: sahifada yo'q kod (#52) — server topgan buyurtmaning o'zi, kuryerniki ekani ro'yxat
   * so'rovi («EL-N») bilan tekshiriladi; «o'xshash mijoz» (bir xil ism) bo'yicha boshqa qator tanlanmaydi (#54);
   * qidiruv xatosi «topilmadi» emas (#56); yuborilgani — «Allaqachon yuborilgan» (#64); ro'yxat sursa tanlov qoladi (#65).
   */
  describe("sahifada yo'q kod", () => {
    const TOKEN = "d1d1d1d1d1d1d1d1d1d1d1d1";
    const scanned = (over: Record<string, unknown> = {}) => ({
      id: "2050",
      status: "cancelled",
      customer: { id: "c-77", name: "Malika Yusupova" },
      market: { id: "201", name: "Baraka Shop" },
      ...over,
    });
    const mockApi = (qr: { data?: unknown; error?: unknown }, courierRows: Row[] = []) =>
      vi.spyOn(api, "get").mockImplementation((url: string) => {
        if (url.includes("qr-code")) {
          return qr.error ? Promise.reject(qr.error) : Promise.resolve({ data: { statusCode: 200, data: qr.data } });
        }
        if (url === "orders/courier/orders") {
          return Promise.resolve({ data: { statusCode: 200, data: { data: courierRows, total: courierRows.length } } });
        }
        return Promise.reject(Object.assign(new Error("Not found"), { response: { status: 404 } }));
      });

    afterEach(() => vi.restoreAllMocks());

    it("boshqa sahifadagi o'z bekori — o'zi tanlanadi (bir xil ismli qator emas), yuboriladi", async () => {
      const user = userEvent.setup();
      state.rows = cancelledRows();
      const get = mockApi({ data: scanned() }, [order("2050", "Malika Yusupova", { status: "cancelled" })]);
      renderPage("/orders?status=cancelled");

      act(() => {
        void getActiveScanTarget()!.onScan(TOKEN, "camera");
      });

      const bar = await screen.findByRole("region", { name: "Tanlangan buyurtmalar" });
      expect(bar).toHaveTextContent("1 ta buyurtma tanlandi");
      expect(screen.getByRole("checkbox", { name: "№2001 ni tanlash" })).not.toBeChecked();
      expect(get).toHaveBeenCalledWith("orders/courier/orders", {
        params: { status: "cancelled", search: "EL-102050", page: 1, limit: 10 },
        failFast: true,
      });
      expect(getActiveScanTarget()?.list?.[0]).toMatchObject({ key: "order:2050", title: "№EL-102050 · Malika Yusupova" });

      await user.click(within(bar).getByRole("button", { name: "Tanlanganlarni jo'natish — 1 ta" }));
      expect(sendToPost).toHaveBeenCalledWith(["2050"]);
    });

    it("bekor, lekin kuryerning ro'yxatida yo'q (boshqa kuryer / filialda) — «Sizning ro'yxatingizda yo'q»", async () => {
      state.rows = cancelledRows();
      mockApi({ data: scanned() }, []);
      renderPage("/orders?status=cancelled");

      act(() => {
        void getActiveScanTarget()!.onScan(TOKEN, "manual");
      });

      expect(await screen.findByText("Sizning ro'yxatingizda yo'q")).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Tanlangan buyurtmalar" })).toBeNull();
      expect(screen.getByRole("checkbox", { name: "№2001 ni tanlash" })).not.toBeChecked();
    });

    it("allaqachon yuborilgan — «Allaqachon yuborilgan», ro'yxat so'ralmaydi", async () => {
      state.rows = cancelledRows();
      const get = mockApi({ data: scanned({ status: "cancelled (sent)" }) });
      renderPage("/orders?status=cancelled");

      act(() => {
        void getActiveScanTarget()!.onScan(TOKEN, "manual");
      });

      expect(await screen.findByText("Allaqachon yuborilgan")).toBeInTheDocument();
      expect(get.mock.calls.map(([url]) => url)).not.toContain("orders/courier/orders");
    });

    it("tarmoq xatosi — «Tekshirib bo'lmadi — qayta skanerlang», «Buyurtma topilmadi» emas", async () => {
      state.rows = cancelledRows();
      mockApi({ error: { isAxiosError: true, code: "ERR_NETWORK", request: {}, message: "Network Error" } });
      renderPage("/orders?status=cancelled");

      act(() => {
        void getActiveScanTarget()!.onScan(TOKEN, "manual");
      });

      expect(await screen.findByText("Internet aloqasi yo'q")).toBeInTheDocument();
      expect(screen.queryByText("Buyurtma topilmadi")).toBeNull();
      expect(getActiveScanTarget()?.list).toEqual([]);
    });

    it("ro'yxat surilsa (yangilanish / sahifa) — tanlangan buyurtma tanlovdan jim tushmaydi", async () => {
      const user = userEvent.setup();
      state.rows = cancelledRows();
      state.total = 12;
      renderPage("/orders?status=cancelled");

      act(() => {
        void getActiveScanTarget()!.onScan("2001", "camera");
      });
      expect(screen.getByRole("region", { name: "Tanlangan buyurtmalar" })).toHaveTextContent("1 ta buyurtma tanlandi");

      state.rows = [order("2009", "Yangi Mijoz", { status: "cancelled" }), order("2002", "Bekzod Aliyev", { status: "cancelled" })];
      await user.click(screen.getByRole("button", { name: "Keyingi sahifa" }));

      expect(await screen.findByRole("checkbox", { name: "№2009 ni tanlash" })).toBeInTheDocument();
      expect(screen.getByRole("region", { name: "Tanlangan buyurtmalar" })).toHaveTextContent("1 ta buyurtma tanlandi");
    });
  });

  it("boshqa tabda kamera maqsadi yo'q (markaziy tugma universal skanerni ochadi)", () => {
    state.rows = [order("1001", "Laylo Hasanova")];
    renderPage("/orders?status=waiting");
    expect(getActiveScanTarget()).toBeNull();
  });

  it("bekor qilinganlar jadvalida amallar ustuni yo'q", () => {
    state.rows = cancelledRows();
    renderPage("/orders?status=cancelled");
    expect(screen.queryByRole("columnheader", { name: "Amallar" })).toBeNull();
    expect(screen.getByRole("table", { name: "Pochtaga yuborilmagan bekor qilingan buyurtmalar" })).toBeInTheDocument();
  });
});

describe("Kuryer buyurtmalari — telefon (< 768)", () => {
  let restore: () => void;
  beforeEach(() => {
    restore = mockPhone(true);
  });
  afterEach(() => restore());

  it("tablar va qidiruv karta ustida, ro'yxat — kartalar (jadval yo'q), kartada amallar", () => {
    state.rows = [order("1001", "Laylo Hasanova")];
    renderPage();

    const card = screen.getByRole("region", { name: "Kutilayotgan buyurtmalar" });
    expect(within(card).queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("tablist", { name: "Buyurtmalar turi" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    // Telefonda sana filtri yo'q (maket: faqat qidiruv).
    expect(screen.queryByRole("button", { name: /Sana oralig'i/ })).toBeNull();

    const item = within(card).getByRole("list", { name: "Kutilayotgan buyurtmalar" });
    expect(within(item).getByRole("link", { name: /№1001/ })).toHaveAttribute("href", expect.stringMatching(/edit\/1001$/));
    expect(within(item).getByRole("link", { name: /qo'ng'iroq qilish/ })).toHaveAttribute("href", "tel:+998902146631");
    expect(within(item).getByRole("button", { name: "Laylo Hasanova: sotish" })).toBeInTheDocument();
    expect(within(item).getByRole("button", { name: "Laylo Hasanova: bekor qilish" })).toBeInTheDocument();
  });

  it("rwAy8Qyk: kartada «№EL-100081 · tuman · market»", () => {
    state.rows = [order("81", "Laylo Hasanova", { order_number: "EL-100081" })];
    renderPage();

    const item = screen.getByRole("list", { name: "Kutilayotgan buyurtmalar" });
    const link = within(item).getByRole("link", { name: /№EL-100081/ });
    expect(link).toHaveAttribute("href", expect.stringMatching(/edit\/81$/));
    expect(link).toHaveTextContent("№EL-100081 · Qibray tumani · Baraka Shop");
  });

  it("bekor qilinganlar: «Barchasini tanlash» → pastki panelda yuborish tugmasi", async () => {
    const user = userEvent.setup();
    state.rows = [
      order("2001", "Malika Yusupova", { status: "cancelled" }),
      order("2002", "Bekzod Aliyev", { status: "cancelled" }),
    ];
    renderPage("/orders?status=cancelled");

    expect(screen.getByRole("note")).toHaveTextContent("Skaner bilan buyurtma QR kodini o'qitsangiz");
    await user.click(screen.getByRole("checkbox", { name: "Barchasini tanlash" }));
    expect(screen.getByText("2 / 2 ta tanlandi")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tanlanganlarni jo'natish — 2 ta" }));
    expect(sendToPost).toHaveBeenCalledWith(["2001", "2002"]);
  });
});

describe("Kuryer buyurtmalari — COURIER-SCAN: kuryer skani = qabul, «Qabul qilish» tugmasi yo'q (2026-11-17)", () => {
  let patchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    patchSpy = vi.spyOn(api, "patch").mockResolvedValue({ data: {} } as never);
    state.rows = [
      // Skan bilan olingan — darhol «Kutilmoqda» va kuryerda (yorliq «Kuryerda»).
      order("1005", "Skan bilan olingan", { status: "waiting", courier_id: "u-1", holder_type: "COURIER" }),
      // Menejer biriktirgan, hali yo'lda (pochtasi bor) va mijoz kutilmoqda — ham faqat «Sotish / Bekor».
      order("1001", "Yo'ldagi mijoz", { status: "on_the_road", post_id: "p-7" }),
      order("1006", "Shahzod Valiyev", { status: "waiting_customer", post_id: "p-7" }),
      order("1003", "Kutilayotgan mijoz"),
    ];
  });

  afterEach(() => patchSpy.mockRestore());

  it("⭐ faol qatorlarda faqat «Sotish» + «Bekor qilish»; «Qabul qilish» hech qayerda yo'q", () => {
    renderPage();

    for (const [id, name] of [
      ["1005", "Skan bilan olingan"],
      ["1001", "Yo'ldagi mijoz"],
      ["1006", "Shahzod Valiyev"],
      ["1003", "Kutilayotgan mijoz"],
    ] as const) {
      const row = screen.getByText(name).closest("tr")!;
      expect(within(row).getByRole("button", { name: `№${id} ni sotish` })).toHaveTextContent("Sotish");
      expect(within(row).getByRole("button", { name: `№${id} ni bekor qilish` })).toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: /qabul qilish/i })).toBeNull();
    expect(screen.queryByText("Qabul qilish")).toBeNull();
  });

  it("⭐ kuryerdagi tayyor buyurtma yorlig'i — «Kuryerda» (kuryersiz «Kutilmoqda» o'zgarmaydi)", () => {
    renderPage();

    const taken = screen.getByText("Skan bilan olingan").closest("tr")!;
    expect(within(taken).getByText("Kutilmoqda · kuryerda")).toBeInTheDocument();
    expect(within(taken).queryByText("Yo'lda")).toBeNull();
  });

  it("⭐ yo'ldagi qatorda «Sotish» / «Bekor» — oyna ochiladi, FE qabul so'rovini yubormaydi (backend o'zi qabul qiladi)", async () => {
    const user = userEvent.setup();
    renderPage();

    const road = screen.getByText("Yo'ldagi mijoz").closest("tr")!;
    await user.click(within(road).getByRole("button", { name: "№1001 ni sotish" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(patchSpy).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(within(road).getByRole("button", { name: "№1001 ni bekor qilish" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(patchSpy).not.toHaveBeenCalled();
  });

  it("«Barchasi» tabida ham — «Qabul qilish» yo'q", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("tab", { name: "Barchasi" }));

    const road = screen.getByText("Yo'ldagi mijoz").closest("tr")!;
    expect(within(road).getByRole("button", { name: "№1001 ni sotish" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /qabul qilish/i })).toBeNull();
  });

  it("telefon kartasi: faqat «Sotish | Bekor qilish» (tepada «Qabul qilish» yo'q)", () => {
    const restore = mockPhone(true);
    try {
      renderPage();
      const list = screen.getByRole("list", { name: "Kutilayotgan buyurtmalar" });
      expect(within(list).getByRole("button", { name: "Yo'ldagi mijoz: sotish" })).toBeInTheDocument();
      expect(within(list).getByRole("button", { name: "Yo'ldagi mijoz: bekor qilish" })).toBeInTheDocument();
      expect(within(list).getByRole("button", { name: "Skan bilan olingan: sotish" })).toBeInTheDocument();
      expect(within(list).queryByRole("button", { name: /qabul qilish/i })).toBeNull();
      expect(patchSpy).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });
});

describe("kuryer filtrlari — «ishlamay qoladi» shikoyati (2026-12-08)", () => {
  it("⭐ tab almashsa sahifa 1 ga qaytadi (ilgari `page=3` qolib, bo'sh sahifa chiqardi)", async () => {
    const user = userEvent.setup();
    state.rows = [order("1001", "Laylo Hasanova")];
    renderPage("/orders?status=all&page=3");
    expect(lastCall()).toMatchObject({ page: 3 });

    await user.click(screen.getByRole("tab", { name: "Kutilayotgan" }));
    expect(search().get("page")).toBeNull();
    expect(search().get("status")).toBe("waiting");
    expect(lastCall()).toMatchObject({ status: "waiting", page: 1 });
  });

  it("⭐ «Barchasi» URL'da saqlanadi — qayta ochilganda (orqaga qaytish, yangilash) o'sha tab, qidiruvi bilan", () => {
    state.rows = [order("1001", "Laylo Hasanova")];
    renderPage("/orders?status=all&orderSearch=Laylo");
    expect(screen.getByRole("tab", { name: "Barchasi" })).toHaveAttribute("aria-selected", "true");
    expect(lastCall()).not.toHaveProperty("status");
    expect(lastCall()).toMatchObject({ search: "Laylo" });
  });

  it("sahifa oxirgisidan tashqarida (oxirgi qatorlar sotildi) — oxirgi sahifaga o'tadi", async () => {
    state.echoPage = true;
    state.rows = [];
    state.total = 12;
    renderPage("/orders?status=waiting&page=3");
    await waitFor(() => expect(search().get("page")).toBe("2"));
  });

  it("eski `search` kaliti (bot havolasi) — `orderSearch` ga ko'chadi va «Filtrlarni tozalash» uni ham o'chiradi", async () => {
    state.rows = [];
    renderPage("/orders?status=waiting&search=Dilnoza");
    await waitFor(() => expect(search().get("search")).toBeNull());
    expect(search().get("orderSearch")).toBe("Dilnoza");
    expect(lastCall()).toMatchObject({ search: "Dilnoza" });
  });

  it("telefon: ko'rinmaydigan sana/yetkazish filtri yoqilgan — ogohlantirish va tozalash tugmasi", async () => {
    const restore = mockPhone(true);
    try {
      const user = userEvent.setup();
      state.rows = [order("1001", "Laylo Hasanova")];
      renderPage("/orders?status=waiting&startDay=2026-12-01&endDay=2026-12-01");
      const note = screen.getByRole("note", { name: "" });
      expect(note).toHaveTextContent("Sana yoki yetkazish filtri yoqilgan");
      await user.click(within(note).getByRole("button", { name: "Filtrlarni tozalash" }));
      expect(search().get("startDay")).toBeNull();
      expect(search().get("endDay")).toBeNull();
      expect(screen.queryByText(/Sana yoki yetkazish filtri yoqilgan/)).not.toBeInTheDocument();
    } finally {
      restore();
    }
  });
});
