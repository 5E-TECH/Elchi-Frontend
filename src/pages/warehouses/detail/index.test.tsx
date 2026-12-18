import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import { rawProduct, rawWarehouse } from "../../../test/warehouseFixtures";
import WarehouseDetailPage from "./index";
import { warehouseEditPatch } from "./model/warehouseEditPatch";

/**
 * Ombor tafsiloti — `/warehouses/:id` (yXC91RRx; maketlar `superadmin-warehouse-detail`, `manager-warehouse-detail`):
 * superadmin/admin — amallar (Excel, kirim, ⋯ inventarizatsiya / to'xtatish, chegara); menejer — faqat ko'rish.
 */

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  saveBlob: vi.fn(),
  print: vi.fn(),
}));

vi.mock("../../products/model/productLabelPrint", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../products/model/productLabelPrint")>()),
  printProductLabels: mocks.print,
}));

vi.mock("../../../shared/api/api", () => ({
  api: { get: mocks.get, post: mocks.post, patch: mocks.patch, put: vi.fn(), delete: mocks.delete },
  API_TIMEOUT_MS: 20_000,
  LONG_REQUEST_TIMEOUT_MS: 120_000,
}));

vi.mock("../../../shared/lib/exportFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../shared/lib/exportFile")>()),
  saveBlob: mocks.saveBlob,
}));

const STOCK = {
  warehouse: { id: "3", name: "Samarqand filiali ombori", status: "ACTIVE" },
  data: [
    { stock_id: "55", product: rawProduct(), market: { id: "121", name: "Baraka Shop" }, on_hand: 0, reserved: 0, available: 0, low_stock_threshold: null, threshold: 10, level: "out", last_movement_at: null },
    {
      stock_id: "56",
      product: rawProduct({ id: "201", name: "Kir yuvish mashinasi 7 kg", barcode: "8806095501239", code: { value: "8806095501239", kind: "barcode", format: "EAN-13" }, chargeable_weight_kg: 38.4, chargeable_basis: "volumetric" }),
      market: { id: "122", name: "Nur Elektronika" },
      on_hand: 4,
      reserved: 1,
      available: 3,
      low_stock_threshold: null,
      threshold: 2,
      level: "ok",
      last_movement_at: null,
    },
  ],
  total: 2,
  page: 1,
  limit: 20,
  facets: { levels: { all: 2, ok: 1, low: 0, out: 1 }, markets: [{ id: "121", name: "Baraka Shop", positions: 1 }] },
};
const MOVEMENTS = {
  data: [
    { id: "901", type: "IN", qty: 40, on_hand_after: 9, reserved_after: 2, ref_type: "stock_in", ref_id: "k", note: null, created_at: "2026-10-24T09:40:00Z", product: { id: "202", name: "Quvvatlagich 20 W" }, market: { id: "121", name: "Baraka Shop" }, actor: { id: "2", name: "Nilufar Rashidova", role: "admin" } },
    { id: "897", type: "ADJUST", qty: -2, on_hand_after: 6, reserved_after: 1, ref_type: "inventory", ref_id: "k2", note: "Oylik", created_at: "2026-10-23T13:04:00Z", product: { id: "131", name: "Ayollar sumkasi" }, market: { id: "123", name: "Ipak Yo'li Savdo" }, actor: { id: "2", name: "Nilufar Rashidova", role: "admin" } },
  ],
  total: 86,
  page: 1,
  limit: 5,
};

let detail: unknown = rawWarehouse({ movements_count: 86 });
/** `GET /branches/11/users`: tahrirlashdagi mas'ul tanlovi — faqat MANAGER. */
const BRANCH_USERS = {
  statusCode: 200,
  data: [
    { id: "500", user_id: "31", role: "MANAGER", user: { id: "31", name: "Dilshod Usmonov", phone_number: "+998915071244" } },
    { id: "501", user_id: "40", role: "MANAGER", user: { id: "40", name: "Javlon Hamroyev", phone_number: "+998935071255" } },
    { id: "502", user_id: "52", role: "COURIER", user: { id: "52", name: "Kuryer Ali", phone_number: "+998905550011" } },
  ],
};

beforeEach(() => {
  detail = rawWarehouse({ movements_count: 86 });
  mocks.get.mockReset().mockImplementation((url: string) => {
    if (url === "warehouses/3") return Promise.resolve({ data: detail });
    if (url === "warehouses/3/stock") return Promise.resolve({ data: STOCK });
    if (url === "warehouses/3/movements") return Promise.resolve({ data: MOVEMENTS });
    if (url === "warehouses/3/export") return Promise.resolve({ data: new Blob(["x"]), headers: {} });
    if (url === "branches/11/users") return Promise.resolve({ data: BRANCH_USERS });
    return Promise.reject(new Error(`kutilmagan: ${url}`));
  });
  mocks.post.mockReset().mockResolvedValue({ data: rawWarehouse({ status: "PAUSED" }) });
  mocks.patch.mockReset().mockResolvedValue({ data: { warehouse_id: "3", product_id: "142", low_stock_threshold: 7, effective_threshold: 7 } });
  mocks.delete.mockReset();
  mocks.saveBlob.mockReset();
  mocks.print.mockReset().mockReturnValue(true);
});

const renderAs = (role: string, userId = "1", branchType?: string, branchId = "11", route = "/warehouses/3") =>
  renderWithProviders(
    <Routes>
      <Route path="/warehouses/:id" element={<WarehouseDetailPage />} />
    </Routes>,
    {
      route,
      preloadedState: {
        role: { id: userId, role, region: null, name: role },
        user: {
          user: { id: userId, role, ...(branchType ? { branch: { id: branchId, type: branchType } } : {}) },
          isAuthenticated: true,
          accessToken: null,
          loading: false,
          isAppInitializing: false,
          error: null,
        },
      } as never,
    },
  );

describe("Ombor tafsiloti — superadmin, admin", () => {
  it("sarlavha, KPI, qoldiq jadvali va «Oxirgi harakatlar»", async () => {
    renderAs("superadmin");
    expect(await screen.findByRole("heading", { level: 1, name: "Samarqand filiali ombori" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Omborlar/ })).toHaveAttribute("href", "/warehouses");
    expect(screen.getByText("Mas'ul: Dilshod Usmonov, filial menejeri")).toBeInTheDocument();
    expect(screen.getByText("Ochilgan: 14.09.2026")).toBeInTheDocument();
    expect(screen.getByText("sotish uchun mavjud 448 dona")).toBeInTheDocument();
    expect(screen.getByText("14 ta faol buyurtmada")).toBeInTheDocument();
    const table = await screen.findByRole("table", { name: "Ombordagi mahsulotlar" });
    expect(within(table).getByText("Simsiz quloqchin")).toBeInTheDocument();
    expect(within(table).getAllByText("ELC-P-000142").length).toBeGreaterThan(0);
    expect(within(table).getByText("Tugagan")).toBeInTheDocument();
    expect(within(table).getByText("38,4 kg")).toBeInTheDocument();
    expect(within(table).getByText("hajm bo'yicha")).toBeInTheDocument();
    const recent = await screen.findByRole("list", { name: "Oxirgi harakatlar" });
    expect(within(recent).getByText("Mahsulot qo'shildi")).toBeInTheDocument();
    expect(within(recent).getByText("+40 dona")).toBeInTheDocument();
    expect(within(recent).getByText("Inventarizatsiya: 8 → 6")).toBeInTheDocument();
    // Band yozuvlari «Oxirgi harakatlar» da ham yashirin (ega 2026-12-16).
    expect(mocks.get).toHaveBeenCalledWith("warehouses/3/movements", {
      params: { page: 1, limit: 5, type: "IN,OUT,RETURN,ADJUST,MOVE_IN,MOVE_OUT" },
    });
    expect(screen.getByRole("button", { name: "Mahsulot qo'shish" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ombor amallari/ })).toBeInTheDocument();
  });

  it("«Holat» filtri — `level`; «Excelga yuklash» joriy filtrlar bilan", async () => {
    const user = userEvent.setup();
    renderAs("admin");
    await screen.findByRole("table", { name: "Ombordagi mahsulotlar" });
    await user.click(screen.getByRole("combobox", { name: /Holat/ }));
    await user.click(await screen.findByRole("option", { name: /Tugagan/ }));
    await waitFor(() =>
      expect(mocks.get).toHaveBeenCalledWith("warehouses/3/stock", { params: { page: 1, limit: 20, level: "out" } }),
    );
    await user.click(screen.getByRole("button", { name: "Excelga yuklash" }));
    await waitFor(() =>
      expect(mocks.get).toHaveBeenCalledWith("warehouses/3/export", { params: { level: "out" }, responseType: "blob", timeout: 120_000 }),
    );
    expect(mocks.saveBlob).toHaveBeenCalledWith(expect.any(Blob), "ombor-3-qoldiq.xlsx");
  });

  it("⭐ qidiruvga yozilib, 400 ms ichida «Holat» tanlansa — ikkalasi ham saqlanadi (kechikkan qidiruv filtrni tushirmaydi)", async () => {
    const user = userEvent.setup();
    renderAs("admin");
    await screen.findByRole("table", { name: "Ombordagi mahsulotlar" });

    await user.type(screen.getByRole("searchbox", { name: /qidir/i }), "quloq");
    await user.click(screen.getByRole("combobox", { name: /Holat/ }));
    await user.click(await screen.findByRole("option", { name: /Tugagan/ }));

    await waitFor(() =>
      expect(mocks.get).toHaveBeenCalledWith("warehouses/3/stock", {
        params: { page: 1, limit: 20, search: "quloq", level: "out" },
      }),
    );
    // Ilgari: taymer eski `filters` bilan ishlab, tanlangan «Holat» ni jimgina tushirib yuborardi.
    await new Promise((resolve) => setTimeout(resolve, 500));
    const lastStock = mocks.get.mock.calls.filter(([url]) => url === "warehouses/3/stock").at(-1);
    expect(lastStock?.[1]).toEqual({ params: { page: 1, limit: 20, search: "quloq", level: "out" } });
  });

  it("⋯ → «Omborni to'xtatish» — tasdiq oynasi, so'ng POST pause", async () => {
    const user = userEvent.setup();
    renderAs("superadmin");
    await user.click(await screen.findByRole("button", { name: /Ombor amallari/ }));
    await user.click(screen.getByRole("menuitem", { name: /Omborni to'xtatish/ }));
    const confirm = await screen.findByRole("alertdialog", { name: "Omborni to'xtatasizmi?" });
    expect(mocks.post).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "To'xtatish" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("warehouses/3/pause", {}));
    expect(await screen.findByText("Ombor to'xtatildi")).toBeInTheDocument();
  });

  it("to'xtatilgan omborda — «Qayta yoqish» (POST resume)", async () => {
    detail = rawWarehouse({ status: "PAUSED", paused_at: "2026-10-20T12:30:00Z" });
    const user = userEvent.setup();
    renderAs("superadmin");
    expect(await screen.findByText("To'xtatilgan")).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Ombor amallari/ }));
    await user.click(screen.getByRole("menuitem", { name: /Qayta yoqish/ }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Qayta yoqish" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("warehouses/3/resume", {}));
  });

  it("XtcEyQjb: to'xtatilgan omborda «Mahsulot qo'shish» o'chiq, sababi izohda", async () => {
    detail = rawWarehouse({ status: "PAUSED", paused_at: "2026-10-20T12:30:00Z" });
    renderAs("admin");
    const add = await screen.findByRole("button", { name: "Mahsulot qo'shish" });
    expect(add).toBeDisabled();
    const hint = screen.getByText("To'xtatilgan omborga kirim qilinmaydi — avval qayta yoqing");
    expect(add).toHaveAttribute("aria-describedby", hint.closest("[role=note]")?.id);
  });

  it("«Chegara» — oyna, PATCH stock/:productId", async () => {
    const user = userEvent.setup();
    renderAs("superadmin");
    // Ikki nusxa: nom ostida (< 1280) va «Chegara» ustunida (≥ 1280) — CSS bilan faqat bittasi ko'rinadi.
    const edits = await screen.findAllByRole("button", { name: /Simsiz quloqchin — kam qoldiq chegarasini o'zgartirish/ });
    expect(edits).toHaveLength(2);
    await user.click(edits[0]);
    const dialog = await screen.findByRole("dialog", { name: "Kam qoldiq chegarasi" });
    const input = within(dialog).getByRole("textbox", { name: /Chegara/ });
    await user.clear(input);
    await user.type(input, "7");
    await user.click(within(dialog).getByRole("button", { name: "Saqlash" }));
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("warehouses/3/stock/142", { low_stock_threshold: 7 }));
  });

  it("2026-11-13 «Ombordan o'chirish» — har qatorda; qoldiq 4 (band 1) — o'chiq ogohlantirish, qoldiq 0 — DELETE", async () => {
    const user = userEvent.setup();
    mocks.delete.mockResolvedValue({ data: { data: { product_id: "142", written_off: 0, removed: true } } });
    renderAs("superadmin");
    await user.click(await screen.findByRole("button", { name: "«Kir yuvish mashinasi 7 kg» ni ombordan o'chirish" }));
    let dialog = await screen.findByRole("dialog", { name: "Mahsulotni ombordan o'chirish" });
    expect(dialog).toHaveTextContent("1 dona faol buyurtmalarda band");
    expect(within(dialog).getByRole("button", { name: "O'chirish" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Bekor qilish" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Mahsulotni ombordan o'chirish" })).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "«Simsiz quloqchin» ni ombordan o'chirish" }));
    dialog = await screen.findByRole("dialog", { name: "Mahsulotni ombordan o'chirish" });
    await user.click(within(dialog).getByRole("button", { name: "O'chirish" }));
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith("warehouses/3/stock/142", { data: {} }));
  });

  describe("«Tarix» tabi (ega 2026-12-16)", () => {
    const PHYSICAL = "IN,OUT,RETURN,ADJUST,MOVE_IN,MOVE_OUT";
    const historyRow = (id: string, type: string, qty: number, onHand: number, orderId: string | null, extra = {}) => ({
      id,
      type,
      qty,
      on_hand_after: onHand,
      reserved_after: 0,
      ref_type: orderId ? "order" : "stock_in",
      ref_id: orderId ?? "k",
      order_id: orderId,
      note: null,
      created_at: "2026-12-15T10:05:00Z",
      product: { id: "201", name: "Kir yuvish mashinasi 7 kg" },
      market: { id: "122", name: "Nur Elektronika" },
      actor: { id: "2", name: "Nilufar Rashidova", role: "admin" },
      ...extra,
    });
    const HISTORY = {
      data: [
        historyRow("910", "RETURN", 1, 5, "10236"),
        historyRow("909", "OUT", -2, 4, "10241"),
        historyRow("908", "IN", 6, 6, null, { note: "Yangi partiya" }),
        historyRow("907", "ADJUST", -1, 0, null, { ref_type: "inventory", ref_id: "k2", note: "Oylik" }),
      ],
      total: 4,
      page: 1,
      limit: 20,
    };
    beforeEach(() => {
      const base = mocks.get.getMockImplementation()!;
      mocks.get.mockImplementation((url: string, config?: unknown) =>
        url === "warehouses/3/movements" ? Promise.resolve({ data: HISTORY }) : base(url, config),
      );
    });

    it("sukut — band yozuvlarisiz; qatorda buyurtma havolasi, ±miqdor va keyingi qoldiq", async () => {
      const user = userEvent.setup();
      renderAs("superadmin");
      await user.click(await screen.findByRole("tab", { name: "Tarix" }));
      const table = await screen.findByRole("table", { name: "Ombor tarixi" });
      expect(mocks.get).toHaveBeenCalledWith("warehouses/3/movements", { params: { page: 1, limit: 20, type: PHYSICAL } });
      expect(screen.getByText(/Band qilish yozuvlari ko'rsatilmaydi/)).toBeInTheDocument();
      const [, back, out, stockIn, count] = within(table).getAllByRole("row");
      // «Qaysi buyurtmaga nechta ketdi» — buyurtma raqami bosiladi, tafsilotga olib boradi.
      expect(within(out).getByText("Chiqim")).toBeInTheDocument();
      expect(within(out).getByRole("link", { name: "№10241" })).toHaveAttribute("href", "/orders/edit/10241");
      expect(within(out).getByText(/buyurtmaga ketdi/)).toBeInTheDocument();
      expect(within(out).getByText("−2 dona")).toBeInTheDocument();
      expect(within(out).getByText("4 dona")).toBeInTheDocument();
      // «Qaysi bekor buyurtmadan nechta kirdi».
      expect(within(back).getByText("Omborga qaytdi")).toBeInTheDocument();
      expect(within(back).getByRole("link", { name: "№10236" })).toHaveAttribute("href", "/orders/edit/10236");
      expect(within(back).getByText(/Bekor qilingan/)).toBeInTheDocument();
      expect(within(back).getByText("+1 dona")).toBeInTheDocument();
      expect(within(stockIn).getByText("Kirim")).toBeInTheDocument();
      expect(within(stockIn).getByText("Yangi partiya")).toBeInTheDocument();
      expect(within(stockIn).getByText("+6 dona")).toBeInTheDocument();
      expect(within(count).getByText("Inventarizatsiya")).toBeInTheDocument();
      expect(within(count).getByText(/Sanoq: 1 → 0/)).toBeInTheDocument();
      expect(within(count).getByText("Nilufar Rashidova, admin")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Oxirgi harakatlar" })).not.toBeInTheDocument();
    });

    it("«Turi»: band harakatlari faqat tanlanganda; «Omborga qaytdi» (hfkhYrGk №2 — «Qaytdi» emas)", async () => {
      const user = userEvent.setup();
      renderAs("superadmin");
      await user.click(await screen.findByRole("tab", { name: "Tarix" }));
      await screen.findByRole("table", { name: "Ombor tarixi" });
      await user.click(screen.getByRole("combobox", { name: /Turi/ }));
      expect(screen.queryByRole("option", { name: "Qaytdi" })).not.toBeInTheDocument();
      await user.click(await screen.findByRole("option", { name: /Band harakatlari/ }));
      await waitFor(() =>
        expect(mocks.get).toHaveBeenCalledWith("warehouses/3/movements", { params: { page: 1, limit: 20, type: "RESERVE,RELEASE" } }),
      );
      expect(screen.queryByText(/Band qilish yozuvlari ko'rsatilmaydi/)).not.toBeInTheDocument();
      await user.click(screen.getByRole("combobox", { name: /Turi/ }));
      await user.click(await screen.findByRole("option", { name: /Omborga qaytdi/ }));
      await waitFor(() =>
        expect(mocks.get).toHaveBeenCalledWith("warehouses/3/movements", { params: { page: 1, limit: 20, type: "RETURN" } }),
      );
    });

    it("buyurtma raqami bo'yicha — `order_id` (BE #935: qisman sotuv bolalari ham)", async () => {
      const user = userEvent.setup();
      renderAs("superadmin");
      await user.click(await screen.findByRole("tab", { name: "Tarix" }));
      await screen.findByRole("table", { name: "Ombor tarixi" });
      await user.type(screen.getByRole("searchbox", { name: "Buyurtma raqami" }), "№10241{Enter}");
      await waitFor(() =>
        expect(mocks.get).toHaveBeenCalledWith("warehouses/3/movements", {
          params: { page: 1, limit: 20, type: PHYSICAL, order_id: "10241" },
        }),
      );
    });

    it("havoladagi filtrlar: davr (ish kuni, `to` — keyingi kun boshi), tur, mahsulot", async () => {
      renderAs("superadmin", "1", undefined, "11", "/warehouses/3?tab=movements&from=2026-12-01&to=2026-12-15&kind=out&product=201&productName=Kir%20yuvish%20mashinasi%207%20kg");
      await screen.findByRole("table", { name: "Ombor tarixi" });
      expect(mocks.get).toHaveBeenCalledWith("warehouses/3/movements", {
        params: {
          page: 1,
          limit: 20,
          type: "OUT",
          from: "2026-11-30T19:00:00.000Z",
          to: "2026-12-15T19:00:00.000Z",
          product_id: "201",
        },
      });
      expect(screen.getByRole("combobox", { name: /Mahsulot/ })).toHaveValue("Kir yuvish mashinasi 7 kg");
      expect(screen.getByRole("tab", { name: "Tarix" })).toHaveAttribute("aria-selected", "true");
    });

    describe("FE-2 — BE #935: davr jami va sabab kodlari", () => {
      const SUMMARY = { in: 15, out: 6, returned: 3, adjust_plus: 0, adjust_minus: 4, net: 8, opening_on_hand: null, closing_on_hand: null };
      const withV2 = (summary: Record<string, unknown>) => {
        const base = mocks.get.getMockImplementation()!;
        mocks.get.mockImplementation((url: string, config?: { params?: { type?: string } }) =>
          url === "warehouses/3/movements"
            ? Promise.resolve({
                data: {
                  ...HISTORY,
                  data: [
                    historyRow("921", "RETURN", 1, 3, "701", {
                      parent_order_id: "700",
                      reason: { code: "partial_return", label: "Qisman sotuv qoldig'i #701 (ota #700) qaytdi" },
                    }),
                    historyRow("920", "ADJUST", -3, 0, null, {
                      ref_type: null,
                      ref_id: "remove:5",
                      note: "Ombordan o'chirildi: Yaroqsiz qadoq",
                      reason: { code: "remove", label: "Ombordan o'chirildi" },
                    }),
                    historyRow("919", "OUT", -1, 4, "702", { reason: { code: "teleport_out", label: "Yangi turdagi chiqim" } }),
                  ],
                  total: 3,
                  summary,
                },
              })
            : base(url, config),
        );
      };

      it("tepada davr jami; qisman sotuv qoldig'i — bola va ota havolasi; ombordan o'chirish; noma'lum kod — yorliq", async () => {
        withV2(SUMMARY);
        const user = userEvent.setup();
        renderAs("superadmin");
        await user.click(await screen.findByRole("tab", { name: "Tarix" }));
        const totals = await screen.findByRole("region", { name: "Davr jami" });
        const value = (label: string) => within(totals).getByText(label).nextElementSibling?.textContent;
        expect(value("Kirim")).toBe("+15 dona");
        expect(value("Chiqim")).toBe("−6 dona");
        expect(value("Omborga qaytdi")).toBe("+3 dona");
        expect(value("Tuzatish")).toBe("−4 dona");
        expect(value("Sof o'zgarish")).toBe("+8 dona");
        expect(within(totals).queryByText(/davr boshida/)).not.toBeInTheDocument();

        const table = screen.getByRole("table", { name: "Ombor tarixi" });
        const [, partial, removed, unknown] = within(table).getAllByRole("row");
        expect(within(partial).getByText(/Qisman sotuv qoldig'i/)).toBeInTheDocument();
        expect(within(partial).getByRole("link", { name: "№701" })).toHaveAttribute("href", "/orders/edit/701");
        expect(within(partial).getByRole("link", { name: "№700" })).toHaveAttribute("href", "/orders/edit/700");
        expect(within(removed).getByText("O'chirildi")).toBeInTheDocument();
        // e2e B12: BE izohi «Ombordan o'chirildi: <sabab>» — faqat sabab qo'shiladi, takror yo'q.
        expect(removed).toHaveTextContent("Ombordan o'chirildi: 3 → 0 · Yaroqsiz qadoq");
        expect(removed.textContent?.match(/Ombordan o'chirildi/g)).toHaveLength(1);
        expect(within(unknown).getByText("Yangi turdagi chiqim")).toBeInTheDocument();

        // Band yozuvlarida jami ma'nosiz — chizilmaydi.
        await user.click(screen.getByRole("combobox", { name: /Turi/ }));
        await user.click(await screen.findByRole("option", { name: /Band harakatlari/ }));
        await waitFor(() => expect(screen.queryByRole("region", { name: "Davr jami" })).not.toBeInTheDocument());
      });

      it("bitta mahsulot — davr boshidagi va oxiridagi qoldiq", async () => {
        withV2({ ...SUMMARY, opening_on_hand: 2, closing_on_hand: 9 });
        renderAs("superadmin", "1", undefined, "11", "/warehouses/3?tab=movements&product=201&productName=Kir");
        const totals = await screen.findByRole("region", { name: "Davr jami" });
        expect(within(totals).getByText("Qoldiq: davr boshida 2 dona → oxirida 9 dona")).toBeInTheDocument();
      });

      it("eski backend (`summary` yo'q) — jami chizilmaydi", async () => {
        const user = userEvent.setup();
        renderAs("superadmin");
        await user.click(await screen.findByRole("tab", { name: "Tarix" }));
        await screen.findByRole("table", { name: "Ombor tarixi" });
        expect(screen.queryByRole("region", { name: "Davr jami" })).not.toBeInTheDocument();
      });
    });

    it("qoldiq qatoridan «Tarix» — shu mahsulot filtri bilan", async () => {
      const user = userEvent.setup();
      renderAs("manager", "31");
      const stock = await screen.findByRole("table", { name: "Ombordagi mahsulotlar" });
      await user.click(within(stock).getByRole("link", { name: "«Kir yuvish mashinasi 7 kg» tarixi" }));
      await screen.findByRole("table", { name: "Ombor tarixi" });
      expect(mocks.get).toHaveBeenCalledWith("warehouses/3/movements", {
        params: { page: 1, limit: 20, type: PHYSICAL, product_id: "201" },
      });
      expect(screen.getByRole("tab", { name: "Tarix" })).toHaveAttribute("aria-selected", "true");
    });
  });

  it("hfkhYrGk №2: «Band bo'shadi» (RELEASE) va «Omborga qaytdi» (RETURN) — har biri o'z belgisi va sarlavhasi bilan", async () => {
    const row = (id: string, type: string, qty: number, onHand: number, reserved: number) => ({
      id,
      type,
      qty,
      on_hand_after: onHand,
      reserved_after: reserved,
      ref_type: "order",
      ref_id: id === "905" ? "10244" : "10198",
      order_id: id === "905" ? "10244" : "10198",
      note: null,
      created_at: "2026-10-24T10:05:00Z",
      product: { id: "202", name: "Quvvatlagich 20 W" },
      market: { id: "121", name: "Baraka Shop" },
      actor: { id: "2", name: "Nilufar Rashidova", role: "admin" },
    });
    const base = mocks.get.getMockImplementation()!;
    mocks.get.mockImplementation((url: string, config?: unknown) =>
      url === "warehouses/3/movements"
        ? Promise.resolve({ data: { ...MOVEMENTS, data: [row("905", "RELEASE", -1, 9, 1), row("904", "RETURN", 1, 10, 1)], total: 2 } })
        : base(url, config),
    );
    renderAs("superadmin");
    const recent = await screen.findByRole("list", { name: "Oxirgi harakatlar" });
    const [release, back] = within(recent).getAllByRole("listitem");
    expect(within(release).getByText("Band bo'shadi")).toBeInTheDocument();
    expect(within(release).getByText("Buyurtma №10244 — band bo'shadi")).toBeInTheDocument();
    expect(within(back).getByText("Omborga qaytdi")).toBeInTheDocument();
    expect(within(back).getByText("Buyurtma №10198 omborga qaytdi")).toBeInTheDocument();
    expect(within(back).getByText("+1 dona")).toBeInTheDocument();
    // Ilgari ikkalasi ham «Qaytdi» · «… bekor qilindi» edi.
    expect(within(recent).queryByText("Qaytdi")).not.toBeInTheDocument();
    expect(within(recent).queryByText(/bekor qilindi/)).not.toBeInTheDocument();
    // Qaytish qatorida «· omborga qaytdi» takrori yo'q — faqat «mahsulot · market».
    expect(within(back).getByText("Quvvatlagich 20 W · Baraka Shop")).toBeInTheDocument();
    // Ikonkalar har xil (band bo'shashi — qulf ochildi, qaytish — RotateCcw).
    const iconOf = (item: HTMLElement) => item.querySelector("svg")?.getAttribute("class") ?? "";
    expect(iconOf(release)).toContain("lock-open");
    expect(iconOf(back)).toContain("rotate-ccw");
  });

  it("topilmasa (404) — «Ombor topilmadi»", async () => {
    mocks.get.mockImplementation((url: string) =>
      url === "warehouses/3" ? Promise.reject(Object.assign(new Error("nf"), { response: { status: 404 } })) : Promise.resolve({ data: {} }),
    );
    renderAs("superadmin");
    expect(await screen.findAllByText("Ombor topilmadi")).not.toHaveLength(0);
  });
});

describe("Ombor tafsiloti — filial menejeri (faqat ko'rish)", () => {
  it("amallar yo'q, «Qoldiqni admin boshqaradi», «(siz)», chegara bosilmaydi", async () => {
    renderAs("manager", "31");
    expect(await screen.findByRole("heading", { level: 1, name: "Samarqand filiali ombori" })).toBeInTheDocument();
    expect(screen.getByText("Qoldiqni admin boshqaradi")).toBeInTheDocument();
    expect(screen.getByText("Mas'ul: Dilshod Usmonov (siz)")).toBeInTheDocument();
    expect(screen.getByText("Samarqand filiali · Samarqand viloyati")).toBeInTheDocument();
    await screen.findByRole("table", { name: "Ombordagi mahsulotlar" });
    expect(screen.queryByRole("button", { name: "Mahsulot qo'shish" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ombor amallari/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excelga yuklash" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /kam qoldiq chegarasini o'zgartirish/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ombordan o'chirish/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Omborlar/ })).not.toBeInTheDocument();
  });
});

describe("Ombor tafsiloti — «Stiker chop etish» (ega 2026-12-18: «Faqat qoldiq qatorida»)", () => {
  it("menejer: qatordagi printer → oyna (ko'rinish, «Soni» yoziladi, 58×40) → `printProductLabels`, oyna yopiladi", async () => {
    const user = userEvent.setup();
    renderAs("manager", "31");
    const table = await screen.findByRole("table", { name: "Ombordagi mahsulotlar" });
    await user.click(within(table).getByRole("button", { name: "«Simsiz quloqchin» stikerini chop etish" }));

    const dialog = await screen.findByRole("dialog", { name: "Stiker chop etish" });
    expect(within(dialog).getByText("Simsiz quloqchin · Baraka Shop")).toBeInTheDocument();
    expect(within(dialog).getByRole("img", { name: /Stiker ko'rinishi: Simsiz quloqchin, ELC-P-000142/ })).toBeInTheDocument();
    const copies = within(dialog).getByRole("textbox", { name: "Stikerlar soni (1–500)" });
    await user.clear(copies);
    await user.type(copies, "25");
    await user.click(within(dialog).getByRole("radio", { name: "58×40 mm" }));
    await user.click(within(dialog).getByRole("button", { name: "Chop etish" }));

    expect(mocks.print).toHaveBeenCalledWith(
      { name: "Simsiz quloqchin", market: "Baraka Shop", code: "ELC-P-000142" },
      "58x40",
      25,
      "Stiker ELC-P-000142",
    );
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Stiker chop etish" })).not.toBeInTheDocument());
  });

  it("noutbuk (koordinator 2026-12-18): < 1536 «Kod», «Hisob vazni», < 1280 «Market», «Chegara» nom ostida; «Amallar» yopishgan", async () => {
    renderAs("superadmin");
    const table = await screen.findByRole("table", { name: "Ombordagi mahsulotlar" });
    const header = (name: string) => within(table).getByRole("columnheader", { name });
    expect(header("Kod")).toHaveClass("max-2xl:hidden");
    expect(header("Hisob vazni")).toHaveClass("max-2xl:hidden");
    expect(header("Market")).toHaveClass("max-xl:hidden");
    expect(header("Chegara")).toHaveClass("max-xl:hidden");
    expect(header("Band")).toHaveClass("max-lg:hidden");
    expect(header("Qoldiq")).not.toHaveClass("max-xl:hidden");
    expect(header("Amallar")).toHaveClass("sticky", "right-0");

    // Nom ostida: < 1280 — «market · chegara» qatori, < 1536 — kod va hisob vazni (2xl da butun blok yashirin).
    const row = within(table).getByRole("row", { name: /Kir yuvish mashinasi 7 kg/ });
    const weightLine = within(row).getByText("Hisob vazni: 38,4 kg · hajm bo'yicha");
    expect(weightLine.closest('[class~="2xl:hidden"]')).not.toBeNull();
    const thresholdEdit = within(row).getAllByRole("button", { name: /kam qoldiq chegarasini o'zgartirish \(2\)/ })[0];
    expect(thresholdEdit.closest('[class~="xl:hidden"]')).not.toBeNull();
    expect(within(thresholdEdit.closest('[class~="xl:hidden"]') as HTMLElement).getByText("Nur Elektronika")).toBeInTheDocument();
    // Nom o'raladi (jadval kengaymaydi).
    expect(within(row).getByRole("link", { name: "«Kir yuvish mashinasi 7 kg» tarixi" })).not.toHaveClass("whitespace-nowrap");
  });

  it("brauzer oynani to'ssa — xabar, oyna ochiq qoladi; Elchi kodi yo'q qatorda tugma yo'q", async () => {
    const withoutSku = {
      ...STOCK,
      data: [STOCK.data[0], { ...STOCK.data[1], product: { ...STOCK.data[1].product, sku_code: null } }],
    };
    mocks.get.mockImplementation((url: string) => {
      if (url === "warehouses/3") return Promise.resolve({ data: detail });
      if (url === "warehouses/3/stock") return Promise.resolve({ data: withoutSku });
      if (url === "warehouses/3/movements") return Promise.resolve({ data: MOVEMENTS });
      return Promise.reject(new Error(`kutilmagan: ${url}`));
    });
    mocks.print.mockReturnValue(false);
    const user = userEvent.setup();
    renderAs("superadmin");
    const table = await screen.findByRole("table", { name: "Ombordagi mahsulotlar" });
    expect(within(table).queryByRole("button", { name: "«Kir yuvish mashinasi 7 kg» stikerini chop etish" })).not.toBeInTheDocument();
    // Superadmin'da printer o'chirish tugmasi yonida.
    expect(within(table).getByRole("button", { name: "«Kir yuvish mashinasi 7 kg» ni ombordan o'chirish" })).toBeInTheDocument();

    await user.click(within(table).getByRole("button", { name: "«Simsiz quloqchin» stikerini chop etish" }));
    const dialog = await screen.findByRole("dialog", { name: "Stiker chop etish" });
    await user.click(within(dialog).getByRole("button", { name: "Chop etish" }));
    expect(mocks.print).toHaveBeenCalledWith(expect.objectContaining({ code: "ELC-P-000142" }), "40x30", 1, "Stiker ELC-P-000142");
    expect(await screen.findByText("Chop etish oynasi ochilmadi")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Stiker chop etish" })).toBeInTheDocument();
  });
});

describe("Ombor tafsiloti — registrator (XtcEyQjb, faqat ko'rish)", () => {
  it("«← Omborlar» va «Excelga yuklash» bor; kirim, ⋯ va chegara yo'q; «Faqat ko'rish» izohi", async () => {
    renderAs("registrator");
    expect(await screen.findByRole("heading", { level: 1, name: "Samarqand filiali ombori" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Omborlar/ })).toHaveAttribute("href", "/warehouses");
    expect(screen.getByText("Faqat ko'rish")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Excelga yuklash" })).toBeInTheDocument();
    await screen.findByRole("table", { name: "Ombordagi mahsulotlar" });
    expect(screen.queryByRole("button", { name: "Mahsulot qo'shish" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ombor amallari/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /kam qoldiq chegarasini o'zgartirish/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ombordan o'chirish/ })).not.toBeInTheDocument();
    // Menejer kartasi registratorda yo'q.
    expect(screen.queryByRole("heading", { name: "Ombordan ketadigan buyurtmalar" })).not.toBeInTheDocument();
  });
});

describe("Ombor tafsiloti — registrator o'z filiali omborida (ega 2026-12-16: kirim va inventarizatsiya)", () => {
  const otherWarehouse = rawWarehouse({
    id: "4",
    name: "Buxoro filiali ombori",
    branch_id: "12",
    branch: { id: "12", name: "Buxoro filiali", type: "REGIONAL", status: "active", address: null },
  });
  const withWarehouseList = () => {
    const base = mocks.get.getMockImplementation()!;
    mocks.get.mockImplementation((url: string, config?: unknown) => {
      if (url === "warehouses") return Promise.resolve({ data: { data: [rawWarehouse(), otherWarehouse], total: 2, page: 1, limit: 100 } });
      if (url === "markets" || url.startsWith("markets")) return Promise.resolve({ data: { data: [], total: 0, page: 1, limit: 20 } });
      return base(url, config);
    });
  };

  it("«Mahsulot qo'shish» va «Inventarizatsiya» bor; ⋯ (to'xtatish), chegara va o'chirish — yo'q; «Faqat ko'rish» yo'q", async () => {
    renderAs("registrator", "9", "REGIONAL", "11");
    expect(await screen.findByRole("heading", { level: 1, name: "Samarqand filiali ombori" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mahsulot qo'shish" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Inventarizatsiya" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Excelga yuklash" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ombor amallari/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Faqat ko'rish")).not.toBeInTheDocument();
    await screen.findByRole("table", { name: "Ombordagi mahsulotlar" });
    expect(screen.queryByRole("button", { name: /kam qoldiq chegarasini o'zgartirish/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ombordan o'chirish/ })).not.toBeInTheDocument();
  });

  it("kirim oynasida «Ombor» tanlovida faqat o'z filiali omborlari", async () => {
    withWarehouseList();
    const user = userEvent.setup();
    renderAs("registrator", "9", "REGIONAL", "11");
    await user.click(await screen.findByRole("button", { name: "Mahsulot qo'shish" }));
    const dialog = await screen.findByRole("dialog", { name: "Omborga mahsulot qo'shish" });
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith("warehouses", expect.anything()));
    await user.click(within(dialog).getByRole("combobox", { name: /Ombor/ }));
    expect(await screen.findByRole("option", { name: /Samarqand filiali ombori/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Buxoro filiali ombori/ })).not.toBeInTheDocument();
  });

  it("«Inventarizatsiya» inventarizatsiya oynasini ochadi", async () => {
    const user = userEvent.setup();
    renderAs("registrator", "9", "REGIONAL", "11");
    await user.click(await screen.findByRole("button", { name: "Inventarizatsiya" }));
    expect(await screen.findByRole("dialog", { name: "Inventarizatsiya" })).toBeInTheDocument();
  });

  it("to'xtatilgan omborda kirim o'chiq — «omborni admin qayta yoqadi»", async () => {
    detail = rawWarehouse({ status: "PAUSED", movements_count: 86 });
    renderAs("registrator", "9", "REGIONAL", "11");
    expect(await screen.findByRole("button", { name: "Mahsulot qo'shish" })).toBeDisabled();
    expect(screen.getByText("To'xtatilgan omborga kirim qilinmaydi — omborni admin qayta yoqadi")).toBeInTheDocument();
    expect(screen.queryByText(/avval qayta yoqing/)).not.toBeInTheDocument();
  });

  it("begona filial omborida — «Faqat ko'rish», kirim va inventarizatsiya yo'q", async () => {
    renderAs("registrator", "9", "REGIONAL", "12");
    expect(await screen.findByRole("heading", { level: 1, name: "Samarqand filiali ombori" })).toBeInTheDocument();
    expect(screen.getByText("Faqat ko'rish")).toBeInTheDocument();
    expect(screen.getByText(/Kirim va inventarizatsiya — faqat o'z filialingiz omborida/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mahsulot qo'shish" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Inventarizatsiya" })).not.toBeInTheDocument();
  });
});

describe("Ombor tafsiloti — «Ombordan ketadigan buyurtmalar» (6kHnNH9j, menejer)", () => {
  const order = (id: string, status: string, extra: Record<string, unknown> = {}) => ({
    id,
    status,
    fulfillment_source: "WAREHOUSE",
    warehouse: { id: "3", name: "Samarqand filiali ombori", branch_id: "11" },
    createdAt: "2026-10-24T09:05:00Z",
    customer: { id: "c" + id, name: `Mijoz ${id}`, phone_number: "+998901234567" },
    market: { id: "121", name: "Baraka Shop" },
    district: { id: "45", name: "Urgut tumani" },
    items: [{ id: "i" + id, product_id: "142", quantity: 1, product: { id: "142", name: "Simsiz quloqchin" } }],
    ...extra,
  });
  const PENDING = [order("10244", "received", { holder_type: "BRANCH" }), order("10243", "received", { holder_type: "BRANCH" })];
  const COURIER_HELD = { holder_type: "COURIER", holder_courier_id: "77", courier: { id: "77", name: "Jasur Tursunov" } };
  const WITH_COURIER = [
    order("10237", "waiting", COURIER_HELD),
    // E01: kuryer pochtani hali qabul qilmagan — «Yo'lda», lekin «Kuryerda» chipida.
    order("10236", "on the road", COURIER_HELD),
  ];
  // E01: «kelmagan» tasdiqlangan — `waiting`, lekin posilka filialda (kuryer yo'q) — «Kuryerda» emas.
  const BACK_AT_BRANCH = order("10235", "waiting", { holder_type: "BRANCH", holder_courier_id: null, courier: null });

  beforeEach(() => {
    const base = mocks.get.getMockImplementation()!;
    mocks.get.mockImplementation((url: string, config?: { params?: Record<string, unknown> }) => {
      if (url !== "orders") return base(url, config);
      const status = config?.params?.status as string[];
      const rows =
        config?.params?.courier_hold === "any"
          ? WITH_COURIER
          : config?.params?.courier_hold === "none"
            ? [BACK_AT_BRANCH]
            : status.length === 1 && status[0] === "received"
              ? PENDING
              : [...PENDING, ...WITH_COURIER, BACK_AT_BRANCH];
      return Promise.resolve({ data: { data: rows, total: rows.length, page: 1, limit: 10 } });
    });
  });

  const ordersCalls = () =>
    mocks.get.mock.calls.filter(([url]) => url === "orders").map(([, config]) => (config as { params: Record<string, unknown> }).params);
  const OPEN = ["received", "on the road", "waiting", "waiting_customer"];
  const COURIER_PARAMS = { status: ["on the road", "waiting", "waiting_customer"], courier_hold: "any" };
  const RETURNED_PARAMS = { status: ["on the road", "waiting", "waiting_customer"], courier_hold: "none" };
  const chipCount = (card: HTMLElement, name: RegExp) =>
    Number(within(card).getByRole("button", { name }).textContent?.replace(/\D+/g, ""));

  it("fulfillment_source=WAREHOUSE bilan so'raladi; chip sonlari, holat belgilari (kimda turgani), kuryer va pastki xulosa", async () => {
    renderAs("manager", "31", "REGIONAL");
    const card = (await screen.findByRole("heading", { name: "Ombordan ketadigan buyurtmalar" })).closest("section") as HTMLElement;
    const table = await within(card).findByRole("table", { name: "Ombordan ketadigan buyurtmalar" });
    expect(ordersCalls()).toContainEqual({ fulfillment_source: "WAREHOUSE", status: OPEN, page: 1, limit: 10 });
    expect(ordersCalls()).toContainEqual({ fulfillment_source: "WAREHOUSE", ...COURIER_PARAMS, page: 1, limit: 10 });
    expect(ordersCalls()).toContainEqual({ fulfillment_source: "WAREHOUSE", ...RETURNED_PARAMS, page: 1, limit: 10 });
    expect(within(table).getByRole("link", { name: "№10244" })).toHaveAttribute("href", "/orders/edit/10244");
    // Ikki `received` — «Kuryerga berilmagan»; kuryerdagi — «Kuryerda», yo'ldagi — «Yo'lda»; E01 (ega 2026-12-17):
    // filialga qaytgan `waiting` («kelmagan» tasdiqlangan) — «Filialda — qaytgan», «Kuryerga berilmagan» EMAS.
    expect(within(table).getAllByText("Kuryerga berilmagan")).toHaveLength(2);
    expect(within(table).getAllByText("Kuryerda")).toHaveLength(1);
    expect(within(table).getAllByText("Yo'lda")).toHaveLength(1);
    const back = within(table).getByRole("link", { name: "№10235" }).closest("tr") as HTMLElement;
    expect(within(back).getByText("Filialda — qaytgan")).toBeInTheDocument();
    expect(within(back).queryByText("Kuryerga berilmagan")).not.toBeInTheDocument();
    expect(within(table).getAllByText("Jasur Tursunov")).toHaveLength(2);
    expect(within(table).getAllByText("Simsiz quloqchin × 1").length).toBe(5);
    expect(await within(card).findByRole("button", { name: /Barchasi\s*5/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(card).getByRole("button", { name: /Kuryerda\s*2/ })).toBeInTheDocument();
    expect(await within(card).findByRole("button", { name: /Qaytgan\s*1/ })).toBeInTheDocument();
    // «Barchasi» = qolgan chiplar yig'indisi (5 = 2 + 2 + 1) — har ochiq buyurtma aynan bitta chipda.
    expect(chipCount(card, /^Barchasi/)).toBe(
      chipCount(card, /^Kuryerga berilmagan/) + chipCount(card, /^Kuryerda/) + chipCount(card, /^Qaytgan/),
    );
    expect(within(card).getByText("5 ta buyurtma · 2 tasi kuryerga berilmagan")).toBeInTheDocument();
    // REGIONAL menejer — «Kuryerga biriktirish» (`/dispatch`); izoh skanni aytadi (e2e №10).
    expect(within(card).getByRole("link", { name: "Kuryerga biriktirish" })).toHaveAttribute("href", "/dispatch");
    expect(card).toHaveTextContent("buyurtma QR kodini skanerlab");
    expect(card).not.toHaveTextContent("skanerlash shart emas");
  });

  it("«Kuryerda» chipi — kuryer qo'lidagilar (`courier_hold=any`, yo'lda ham); qidiruv `search` bilan", async () => {
    const user = userEvent.setup();
    renderAs("manager", "31", "REGIONAL");
    const card = (await screen.findByRole("heading", { name: "Ombordan ketadigan buyurtmalar" })).closest("section") as HTMLElement;
    await user.click(await within(card).findByRole("button", { name: /Kuryerda/ }));
    await user.type(within(card).getByRole("searchbox", { name: "Ombordan ketadigan buyurtmalarni qidirish" }), "№10237{Enter}");
    await waitFor(() =>
      expect(ordersCalls()).toContainEqual({ fulfillment_source: "WAREHOUSE", search: "10237", ...COURIER_PARAMS, page: 1, limit: 10 }),
    );
  });

  it("«Qaytgan» chipi — faqat filialga qaytganlar (`courier_hold=none`), qatorda «Filialda — qaytgan»", async () => {
    const user = userEvent.setup();
    renderAs("manager", "31", "REGIONAL");
    const card = (await screen.findByRole("heading", { name: "Ombordan ketadigan buyurtmalar" })).closest("section") as HTMLElement;
    const chip = await within(card).findByRole("button", { name: /Qaytgan\s*1/ });
    await user.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "true");
    await waitFor(() =>
      expect(ordersCalls()).toContainEqual({ fulfillment_source: "WAREHOUSE", ...RETURNED_PARAMS, page: 1, limit: 10 }),
    );
    const table = within(card).getByRole("table", { name: "Ombordan ketadigan buyurtmalar" });
    await waitFor(() => expect(within(table).queryByRole("link", { name: "№10244" })).not.toBeInTheDocument());
    expect(within(table).getAllByRole("link")).toHaveLength(1);
    expect(within(table).getByRole("link", { name: "№10235" })).toBeInTheDocument();
    expect(within(table).getByText("Filialda — qaytgan")).toBeInTheDocument();
    expect(within(card).getByText("1 ta buyurtma")).toBeInTheDocument();
  });

  it("bo'sh — «Ombordan ketadigan buyurtma yo'q»; dispatch qobiliyatisiz filialda «Kuryerga biriktirish» yo'q", async () => {
    const base = mocks.get.getMockImplementation()!;
    mocks.get.mockImplementation((url: string, config?: unknown) =>
      url === "orders" ? Promise.resolve({ data: { data: [], total: 0 } }) : base(url, config),
    );
    renderAs("manager", "31");
    expect(await screen.findByText("Ombordan ketadigan buyurtma yo'q")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Kuryerga biriktirish" })).not.toBeInTheDocument();
  });
});

describe("Ombor tafsiloti — Markaziy ombor (Pa1KaXmj; maket yo'q — eng yaqini superadmin-warehouse-detail)", () => {
  const hqDetail = () =>
    rawWarehouse({
      name: "Markaziy ombor",
      kind: "HQ",
      branch_id: "1",
      branch: { id: "1", name: "Toshkent HQ", type: "HQ", status: "active", address: null },
      region: null,
      manager_user_id: null,
      manager: null,
      movements_count: 86,
    });

  it("«Markaziy» belgisi, «Markaziy ombor · Bosh ofis», «Mas'ul: belgilanmagan», vaqtinchalik izoh; kirim ishlaydi", async () => {
    detail = hqDetail();
    renderAs("superadmin");
    const heading = await screen.findByRole("heading", { level: 1, name: "Markaziy ombor" });
    const header = heading.closest("header")!;
    expect(within(header).getByText("Markaziy")).toBeInTheDocument();
    expect(within(header).getByText("Faol")).toBeInTheDocument();
    expect(within(header).getByText("Markaziy ombor · Bosh ofis")).toBeInTheDocument();
    expect(within(header).getByText("Mas'ul: belgilanmagan")).toBeInTheDocument();
    expect(within(header).queryByText(/filial menejeri/)).not.toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("Markaziy ombor qoldig'i buyurtmalarga keyingi bosqichda ulanadi");
    // Kirim, inventarizatsiya, to'xtatish — o'zgarishsiz (SA/ADMIN).
    expect(screen.getByRole("button", { name: "Mahsulot qo'shish" })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Ombor amallari/ })).toBeInTheDocument();
  });

  it("ombor e2e G bloki: kalit yoqiq (`hq_tier_enabled: true`) — «keyingi bosqichda ulanadi» eslatmasi yo'q; `false` — bor", async () => {
    detail = { ...hqDetail(), hq_tier_enabled: true };
    const view = renderAs("superadmin");
    expect(await screen.findByRole("heading", { level: 1, name: "Markaziy ombor" })).toBeInTheDocument();
    expect(screen.queryByText(/keyingi bosqichda ulanadi/)).not.toBeInTheDocument();
    view.unmount();

    detail = { ...hqDetail(), hq_tier_enabled: false };
    renderAs("superadmin");
    expect(await screen.findByText(/Markaziy ombor qoldig'i buyurtmalarga keyingi bosqichda ulanadi/)).toBeInTheDocument();
  });

  it("registratorda ham belgi va izoh (faqat ko'rish)", async () => {
    detail = hqDetail();
    renderAs("registrator");
    expect(await screen.findByRole("heading", { level: 1, name: "Markaziy ombor" })).toBeInTheDocument();
    expect(screen.getByText("Markaziy ombor · Bosh ofis")).toBeInTheDocument();
    expect(screen.getByText(/Markaziy ombor qoldig'i buyurtmalarga keyingi bosqichda ulanadi/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mahsulot qo'shish" })).not.toBeInTheDocument();
  });

  it("HQ registratori (Bosh ofis omborchisi) Markaziy omborda kirim va inventarizatsiya qiladi", async () => {
    detail = hqDetail();
    renderAs("registrator", "9", "HQ", "1");
    expect(await screen.findByRole("heading", { level: 1, name: "Markaziy ombor" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mahsulot qo'shish" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Inventarizatsiya" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Ombor amallari/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Faqat ko'rish")).not.toBeInTheDocument();
  });

  it("viloyat omborida «Markaziy» belgisi va izoh yo'q", async () => {
    renderAs("admin");
    const heading = await screen.findByRole("heading", { level: 1, name: "Samarqand filiali ombori" });
    expect(within(heading.closest("header")!).queryByText("Markaziy")).not.toBeInTheDocument();
    expect(screen.queryByText(/keyingi bosqichda ulanadi/)).not.toBeInTheDocument();
    expect(screen.queryByText("Mas'ul: belgilanmagan")).not.toBeInTheDocument();
  });
});

describe("Omborni tahrirlash (ombor e2e A07)", () => {
  const openEdit = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole("button", { name: /Ombor amallari/ }));
    await user.click(screen.getByRole("menuitem", { name: /Tahrirlash/ }));
    return screen.findByRole("dialog", { name: "Omborni tahrirlash" });
  };

  it("⋯ → «Tahrirlash»: filial qulf; o'zgarmasa «Saqlash» o'chiq; PATCH faqat o'zgargan nom va manzil", async () => {
    mocks.patch.mockResolvedValueOnce({ data: rawWarehouse({ name: "Samarqand markaziy ombori", address: "Registon ko'chasi 5" }) });
    const user = userEvent.setup();
    renderAs("admin");
    const dialog = await openEdit(user);
    expect(within(dialog).getByDisplayValue("Samarqand filiali · Samarqand viloyati")).toHaveAttribute("readonly");
    const save = within(dialog).getByRole("button", { name: "Saqlash" });
    expect(save).toBeDisabled();
    const name = within(dialog).getByRole("textbox", { name: /Ombor nomi/ });
    await user.clear(name);
    await user.type(name, "Samarqand markaziy ombori");
    await user.type(within(dialog).getByRole("textbox", { name: /Manzil/ }), "Registon ko'chasi 5");
    expect(save).toBeEnabled();
    await user.click(save);
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith("warehouses/3", { name: "Samarqand markaziy ombori", address: "Registon ko'chasi 5" }),
    );
    expect(await screen.findByText("Ombor saqlandi")).toBeInTheDocument();
  });

  it("mas'ul xodim: ro'yxatda faqat filial menejerlari; boshqasi tanlansa — `manager_user_id`", async () => {
    mocks.patch.mockResolvedValueOnce({ data: rawWarehouse({ manager_user_id: "40" }) });
    const user = userEvent.setup();
    renderAs("superadmin");
    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole("combobox", { name: /Mas'ul xodim/ }));
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["Dilshod Usmonov", "Javlon Hamroyev"]);
    await user.click(screen.getByRole("option", { name: "Javlon Hamroyev" }));
    await user.click(within(dialog).getByRole("button", { name: "Saqlash" }));
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("warehouses/3", { manager_user_id: "40" }));
  });

  it("bo'sh nom — xato, so'rov yo'q", async () => {
    const user = userEvent.setup();
    renderAs("admin");
    const dialog = await openEdit(user);
    await user.clear(within(dialog).getByRole("textbox", { name: /Ombor nomi/ }));
    await user.click(within(dialog).getByRole("button", { name: "Saqlash" }));
    expect(await within(dialog).findByText("Ombor nomini kiriting")).toBeInTheDocument();
    expect(mocks.patch).not.toHaveBeenCalled();
  });

  it("registrator — «Tahrirlash» yo'q (⋯ menyu ham yo'q)", async () => {
    renderAs("registrator", "605", "REGIONAL");
    await screen.findByRole("heading", { level: 1, name: /Samarqand filiali ombori/ });
    expect(screen.queryByRole("button", { name: /Ombor amallari/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Tahrirlash/ })).not.toBeInTheDocument();
  });

  it("warehouseEditPatch: tozalangan mas'ul — `null`; Markaziy omborda mas'ul yuborilmaydi; bo'sh manzil o'zgarish emas", () => {
    const base = { name: "Ombor", address: null, managerUserId: "31" };
    expect(warehouseEditPatch(base, { name: " Ombor ", address: "  ", managerUserId: "" }, false)).toEqual({ manager_user_id: null });
    expect(warehouseEditPatch(base, { name: "Ombor", address: "", managerUserId: "40" }, true)).toEqual({});
    expect(warehouseEditPatch({ ...base, address: "Eski" }, { name: "Ombor", address: "", managerUserId: "31" }, false)).toEqual({ address: null });
  });
});
