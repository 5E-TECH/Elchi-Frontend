import { createRef, useState } from "react";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PostOrder } from "../../../../entities/mails";
import i18n from "../../../../i18n";
import { renderWithProviders } from "../../../../test/test-utils";
import OrdersTable from "./OrdersTable";

/**
 * Pochtadagi buyurtmalar kartasi (dizayn v2): sarlavha va skaner izohi, tanlov paneli
 * (`superadmin-mails-detail`), ustunlar (`*-old`, kuryer), qator amallari, saralash, pastki qism.
 */

beforeAll(async () => {
  await i18n.changeLanguage("uz");
});

const order = (id: string, over: Partial<PostOrder> = {}) =>
  ({
    id,
    createdAt: "2026-10-05T09:14:00.000Z",
    updatedAt: "2026-10-05T09:14:00.000Z",
    where_deliver: "address",
    total_price: 100000,
    status: "received",
    address: "Mustaqillik ko'chasi, 21",
    customer: { id: `c${id}`, name: `Mijoz ${id}`, phone_number: "+998914521830" },
    market: { id: "7", name: "Baraka Shop" },
    district: { id: "5", name: "Qarshi sh.", region: { id: "14", name: "Qashqadaryo" } },
    ...over,
  }) as unknown as PostOrder;

const ORDERS = [
  order("101"),
  order("102", { where_deliver: "center", total_price: 240000, status: "cancelled (sent)" }),
  order("103", { total_price: 50000 }),
];

const base = {
  orders: ORDERS,
  selectedIds: new Set<string>(),
  allSelected: false,
  someSelected: false,
  onToggleAll: vi.fn(),
  onToggleOne: vi.fn(),
};

const table = () => screen.getByRole("table", { name: "Pochtadagi buyurtmalar" });
const headers = () => within(table()).getAllByRole("columnheader").map((th) => th.textContent?.trim());

describe("OrdersTable (v2)", () => {
  it("sarlavha, son, skaner izohi va «USB skaner tayyor»; ustunlar maketdagidek", () => {
    renderWithProviders(
      <OrdersTable {...base} scanHint="QR kodni skanerlasangiz, buyurtma ro'yxatda avtomatik tanlanadi" scannerReady />,
    );
    const card = screen.getByRole("region", { name: "Pochtadagi buyurtmalar" });
    expect(within(card).getByRole("heading", { level: 2, name: "Buyurtmalar" })).toBeInTheDocument();
    expect(within(card).getByText("3 ta")).toBeInTheDocument();
    expect(within(card).getByText("QR kodni skanerlasangiz, buyurtma ro'yxatda avtomatik tanlanadi")).toBeInTheDocument();
    expect(within(card).getByRole("status")).toHaveTextContent("USB skaner tayyor");
    expect(headers()).toEqual(["", "Buyurtma", "Mijoz", "Tuman / manzil", "Market", "Holat", "Yetkazish", "Summa"]);
    expect(within(table()).getByRole("link", { name: "№EL-100101" })).toHaveAttribute("href", "/orders/edit/101");
    expect(within(table()).getByText("Bekor · yo'lda")).toBeInTheDocument();
    expect(within(table()).getAllByText("Uygacha")).toHaveLength(2);
    expect(within(table()).getByText("Markazgacha")).toBeInTheDocument();
    // Pastki qism: «N ta buyurtma» · «Jami: X».
    expect(screen.getByText("3 ta buyurtma")).toBeInTheDocument();
    expect(screen.getByText(/^Jami:/).textContent?.replace(/\s/g, " ")).toMatch(/390 000 so'm/);
  });

  it("tanlov paneli: bo'sh — «Hech biri tanlanmagan»; tanlanganda son va izoh; «Barchasini tanlash» / «Tanlovni bekor qilish»", async () => {
    const user = userEvent.setup();
    const onToggleAll = vi.fn();
    const onClear = vi.fn();
    const hint = "Jo'natish va chop etish faqat tanlangan buyurtmalarga qo'llanadi";
    const region = () => screen.getByRole("region", { name: "Tanlangan buyurtmalar" });

    const idle = renderWithProviders(
      <OrdersTable {...base} onToggleAll={onToggleAll} onClearSelection={onClear} selectionHint={hint} />,
    );
    expect(region()).toHaveTextContent("Hech biri tanlanmagan");
    expect(region()).toHaveTextContent("Skanerlang yoki belgilang");
    expect(within(region()).getByRole("button", { name: "Tanlovni bekor qilish" })).toBeDisabled();
    await user.click(within(region()).getByRole("button", { name: "Barchasini tanlash" }));
    expect(onToggleAll).toHaveBeenCalledTimes(1);
    idle.unmount();

    const some = renderWithProviders(
      <OrdersTable
        {...base}
        selectedIds={new Set(["101", "102"])}
        someSelected
        onToggleAll={onToggleAll}
        onClearSelection={onClear}
        selectionHint={hint}
      />,
    );
    expect(region()).toHaveTextContent("2 ta buyurtma tanlandi / 3 ta");
    expect(region()).toHaveTextContent(hint);
    await user.click(within(region()).getByRole("button", { name: "Tanlovni bekor qilish" }));
    expect(onClear).toHaveBeenCalledTimes(1);
    some.unmount();

    renderWithProviders(
      <OrdersTable
        {...base}
        selectedIds={new Set(["101", "102", "103"])}
        allSelected
        onToggleAll={onToggleAll}
        onClearSelection={onClear}
      />,
    );
    // Hammasi tanlangan — «Barchasini tanlash» tanlovni bekor qilmaydi (o'chiq).
    expect(within(region()).getByRole("button", { name: "Barchasini tanlash" })).toBeDisabled();
    expect(onToggleAll).toHaveBeenCalledTimes(1);
  });

  it("qator belgisi «№X ni tanlash» → onToggleOne; sarlavha belgisi → onToggleAll", async () => {
    const user = userEvent.setup();
    const onToggleOne = vi.fn();
    const onToggleAll = vi.fn();
    renderWithProviders(<OrdersTable {...base} onToggleOne={onToggleOne} onToggleAll={onToggleAll} />);
    await user.click(screen.getByRole("checkbox", { name: "№EL-100102 ni tanlash" }));
    expect(onToggleOne).toHaveBeenCalledWith("102");
    await user.click(screen.getByRole("checkbox", { name: "Barcha buyurtmalarni tanlash" }));
    expect(onToggleAll).toHaveBeenCalledTimes(1);
  });

  it("chop etish va savat (superadmin, NEW pochta): «№X ni chop etish» menyusi, «№X ni pochtadan o'chirish»", async () => {
    const user = userEvent.setup();
    const onPrintOne = vi.fn();
    const onDeleteOne = vi.fn();
    renderWithProviders(<OrdersTable {...base} onPrintOne={onPrintOne} onDeleteOne={onDeleteOne} canDelete />);
    await user.click(screen.getByRole("button", { name: "№EL-100101 ni chop etish" }));
    await user.click(screen.getByRole("menuitem", { name: /PDF yorliq \(100×60 mm\)/ }));
    expect(onPrintOne).toHaveBeenCalledWith(expect.objectContaining({ id: "101" }), "pdf_100x60");
    await user.click(screen.getByRole("button", { name: "№EL-100103 ni pochtadan o'chirish" }));
    expect(onDeleteOne).toHaveBeenCalledWith("103");
  });

  it("eski pochta (`history`): belgi, panel va «Holat» yo'q; sana faqat kun", () => {
    renderWithProviders(<OrdersTable {...base} variant="history" readOnly />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("region", { name: "Tanlangan buyurtmalar" })).toBeNull();
    expect(headers()).toEqual(["Buyurtma", "Mijoz", "Tuman / manzil", "Market", "Yetkazish", "Summa"]);
    expect(within(table()).getAllByText("05.10.2026")).toHaveLength(3);
  });

  it("kuryer: havolasiz raqam, «Tuman» ustuni, saralash (Summa) mijoz tomonida", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <OrdersTable
        {...base}
        readOnly
        orderHref={null}
        sortable
        cardVariant="courier"
        columns={["order", "customer", "district", "market", "delivery", "status", "amount"]}
      />,
    );
    expect(within(table()).queryByRole("link")).toBeNull();
    expect(headers()).toEqual(["Buyurtma", "Mijoz", "Tuman", "Market", "Yetkazish", "Holat", "Summa"]);
    const ids = () => within(table()).getAllByText(/^№EL-\d+$/).map((el) => el.textContent);
    await user.click(screen.getByRole("button", { name: "Summa" }));
    expect(ids()).toEqual(["№EL-100102", "№EL-100101", "№EL-100103"]);
    await user.click(screen.getByRole("button", { name: "Summa" }));
    expect(ids()).toEqual(["№EL-100103", "№EL-100101", "№EL-100102"]);
  });

  it("bo'sh — «Buyurtmalar topilmadi»; paket iste'moli: sarlavha, ustunlar va izoh", () => {
    const { unmount } = renderWithProviders(<OrdersTable {...base} orders={[]} />);
    expect(screen.getByText("Buyurtmalar topilmadi")).toBeInTheDocument();
    expect(screen.getByText("Bu pochta uchun hech qanday buyurtma yo'q")).toBeInTheDocument();
    unmount();

    renderWithProviders(
      <OrdersTable
        {...base}
        title="Paketdagi buyurtmalar"
        ariaLabel="Paketdagi buyurtmalar"
        columns={["order", "customer", "address", "delivery", "status", "amount"]}
        selectionHint="Bosh ofisga faqat tanlangan buyurtmalar yuboriladi"
        selectedIds={new Set(["101"])}
        someSelected
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Paketdagi buyurtmalar" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("table", { name: "Paketdagi buyurtmalar" }))
        .getAllByRole("columnheader")
        .map((th) => th.textContent?.trim()),
    ).toEqual(["", "Buyurtma", "Mijoz", "Manzil", "Yetkazish", "Holat", "Summa"]);
    expect(screen.getByText("Bosh ofisga faqat tanlangan buyurtmalar yuboriladi")).toBeInTheDocument();
  });
  it("qator bosilsa — tanlov (v1 dagidek); havola va belgi o'z ishini qiladi; faqat o'qishda — yo'q", async () => {
    const user = userEvent.setup();
    const onToggleOne = vi.fn();
    const { unmount } = renderWithProviders(<OrdersTable {...base} onToggleOne={onToggleOne} />);
    await user.click(within(table()).getByText("Mijoz 102"));
    expect(onToggleOne).toHaveBeenCalledTimes(1);
    expect(onToggleOne).toHaveBeenLastCalledWith("102");
    await user.click(within(table()).getByRole("checkbox", { name: "№EL-100101 ni tanlash" }));
    expect(onToggleOne).toHaveBeenCalledTimes(2);
    expect(onToggleOne).toHaveBeenLastCalledWith("101");
    unmount();

    const readOnlyToggle = vi.fn();
    renderWithProviders(<OrdersTable {...base} readOnly onToggleOne={readOnlyToggle} />);
    await user.click(within(table()).getByText("Mijoz 102"));
    expect(readOnlyToggle).not.toHaveBeenCalled();
  });
});

describe("OrdersTable — paket ko'rinishi (`appearance=\"batch\"`, maket `*-batches-detail*`)", () => {
  it("pastki qism «Jami N ta buyurtma» · summa (pochtadagi «Jami:» emas)", () => {
    renderWithProviders(<OrdersTable {...base} readOnly appearance="batch" />);
    expect(screen.getByText("Jami 3 ta buyurtma")).toBeInTheDocument();
    expect(screen.queryByText(/^Jami:/)).toBeNull();
  });

  describe("telefon (< 768)", () => {
    const original = window.matchMedia;
    beforeEach(() => {
      window.matchMedia = ((query: string) => ({
        matches: query.includes("max-width: 767px"),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })) as typeof window.matchMedia;
    });
    afterEach(() => {
      window.matchMedia = original;
    });

    it("kartada «№X · telefon» + manzil; market — faqat «Market» ustuni bo'lsa", () => {
      const { unmount } = renderWithProviders(
        <OrdersTable
          {...base}
          appearance="batch"
          columns={["order", "customer", "address", "delivery", "status", "amount"]}
        />,
      );
      expect(screen.getByText("№EL-100101 · +998 91 452 18 30")).toBeInTheDocument();
      expect(screen.getAllByText("Mustaqillik ko'chasi, 21")).toHaveLength(3);
      expect(screen.queryByText(/Baraka Shop/)).toBeNull();
      unmount();

      renderWithProviders(
        <OrdersTable
          {...base}
          readOnly
          appearance="batch"
          columns={["order", "customer", "market", "address", "delivery", "status", "amount"]}
        />,
      );
      expect(screen.getByText("№EL-100101 · Baraka Shop · +998 91 452 18 30")).toBeInTheDocument();
      // Paketda telefon izoh qatorida — ism ostida alohida qator yo'q (takrorlanmaydi).
      expect(screen.queryByText("+998 91 452 18 30")).toBeNull();
    });

    it("pochta kartasida mijoz telefoni ism ostida (tafsilotga kirmasdan); raqam yo'q — «Telefon yo'q»", () => {
      const { unmount } = renderWithProviders(<OrdersTable {...base} />);
      const phones = screen.getAllByText("+998 91 452 18 30");
      expect(phones).toHaveLength(3);
      // Karta havolasi ichida (buyurtma tafsilotiga), ism bilan bir kartada.
      expect(phones[0].closest("a")).toHaveAttribute("href", "/orders/edit/101");
      expect(phones[0].closest("a")).toHaveTextContent("Mijoz 101");
      unmount();

      renderWithProviders(
        <OrdersTable {...base} orders={[order("201", { customer: { id: "c201", name: "Raqamsiz" } as never })]} />,
      );
      expect(screen.getByText("Telefon yo'q")).toBeInTheDocument();
    });

    it("eski pochta (`history`) kartasida ham telefon bor", () => {
      renderWithProviders(<OrdersTable {...base} variant="history" readOnly />);
      expect(screen.getAllByText("+998 91 452 18 30")).toHaveLength(3);
    });

    it("pochta ko'rinishi o'zgarmagan: «№X · tuman · market»; skaner belgisi telefonda faqat `scannerReadyOnPhone` bilan", () => {
      const { unmount } = renderWithProviders(<OrdersTable {...base} scannerReady />);
      expect(screen.getByText("№EL-100101 · Qarshi sh. · Baraka Shop")).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveClass("max-md:hidden");
      unmount();

      renderWithProviders(<OrdersTable {...base} scannerReady scannerReadyOnPhone appearance="batch" />);
      expect(screen.getByRole("status")).not.toHaveClass("max-md:hidden");
    });
  });
});

/**
 * MD-1: qidiruv va takroriy telefonlar (opt-in prop'lar) — maketlar `superadmin-mails-detail-search`,
 * `-search-empty`, `-duplicates`. Paket tafsiloti (`/batches/:id`) bu prop'larni bermaydi — o'zgarishsiz.
 */
describe("OrdersTable — qidiruv (MD-1)", () => {
  const search = (over: Partial<NonNullable<Parameters<typeof OrdersTable>[0]["search"]>> = {}) => ({
    value: "",
    onValueChange: vi.fn(),
    active: false,
    visible: ORDERS,
    onSelectRows: vi.fn(),
    ...over,
  });
  const region = () => screen.getByRole("region", { name: "Tanlangan buyurtmalar" });

  it("qidiruv maydoni sarlavha qatorida; yozilganda `onValueChange`; prop'siz — maydon yo'q", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const { unmount } = renderWithProviders(<OrdersTable {...base} search={search({ onValueChange })} />);
    const input = screen.getByRole("searchbox", { name: "Pochtadagi buyurtmalarni qidirish" });
    expect(input).toHaveAttribute("placeholder", "№, mijoz, telefon, tuman, market");
    await user.type(input, "B");
    expect(onValueChange).toHaveBeenLastCalledWith("B");
    // Qidiruv faol emas — oddiy «Barchasini tanlash» va «N ta buyurtma · Jami».
    expect(within(region()).getByRole("button", { name: "Barchasini tanlash" })).toBeInTheDocument();
    expect(screen.getByText("3 ta buyurtma")).toBeInTheDocument();
    unmount();

    renderWithProviders(<OrdersTable {...base} />);
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("natija: holat qatori, «N tasi qidiruvda yashirin», «Ko'rinayotganlarni tanlash», sarlavha belgisi va futer", async () => {
    const user = userEvent.setup();
    const onSelectRows = vi.fn();
    renderWithProviders(
      <OrdersTable
        {...base}
        selectedIds={new Set(["101", "102"])}
        someSelected
        onClearSelection={vi.fn()}
        selectionHint="Jo'natish va chop etish faqat tanlangan buyurtmalarga qo'llanadi"
        search={search({ value: "Mijoz 103", active: true, visible: [ORDERS[2]], onSelectRows })}
      />,
    );
    expect(screen.getByText(/bo'yicha/).closest("p")).toHaveTextContent("«Mijoz 103» bo'yicha 1 ta buyurtma topildi");
    expect(within(table()).getAllByRole("row")).toHaveLength(2);
    expect(region()).toHaveTextContent("2 ta buyurtma tanlandi / 3 ta");
    expect(region()).toHaveTextContent("2 tasi qidiruvda yashirin, lekin tanlangan qoladi");
    expect(within(region()).queryByRole("button", { name: "Barchasini tanlash" })).toBeNull();

    // Nomi ko'rinadigan matndan boshlanadi (WCAG 2.5.3).
    await user.click(within(region()).getByRole("button", { name: "Ko'rinayotganlarni tanlash (1)" }));
    expect(onSelectRows).toHaveBeenLastCalledWith(["103"], true);
    // Sarlavha belgisi — faqat ko'rinadiganlar.
    await user.click(within(table()).getByRole("checkbox", { name: "Barcha buyurtmalarni tanlash" }));
    expect(onSelectRows).toHaveBeenLastCalledWith(["103"], true);

    expect(screen.getByText("1 ta ko'rsatilmoqda · 3 tadan")).toBeInTheDocument();
    expect(screen.getByText(/^Pochta jami:/).textContent?.replace(/\s/g, " ")).toMatch(/390 000 so'm/);
  });

  it("faqat market nomi bo'yicha — «· market nomi bo'yicha»", () => {
    renderWithProviders(
      <OrdersTable {...base} search={search({ value: "Baraka", active: true, visible: ORDERS, byMarket: true })} />,
    );
    expect(screen.getByText(/bo'yicha/).closest("p")).toHaveTextContent(
      "«Baraka» bo'yicha 3 ta buyurtma topildi · market nomi bo'yicha",
    );
  });

  it("natija yo'q: EmptyState + «Qidiruvni tozalash», tanlov paneli qoladi («Tanlanganlar qidiruvda yashirin»)", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderWithProviders(
      <OrdersTable
        {...base}
        selectedIds={new Set(["101"])}
        someSelected
        onClearSelection={vi.fn()}
        search={search({ value: "Dilshod", active: true, visible: [], onValueChange })}
      />,
    );
    expect(screen.queryByRole("table")).toBeNull();
    // Ko'rinadigan sarlavha + jonli hudud (ekran o'quvchisi uchun) — ikkalasida bir xil matn.
    expect(screen.getAllByText("«Dilshod» bo'yicha buyurtma topilmadi")).toHaveLength(2);
    expect(screen.getByTestId("mail-search-status")).toHaveTextContent("«Dilshod» bo'yicha buyurtma topilmadi");
    expect(
      screen.getByText(
        "Buyurtma raqami, ism, telefon, tuman yoki market nomini tekshiring. Telefonni «+998» siz, faqat raqamlar bilan ham yozish mumkin.",
      ),
    ).toBeInTheDocument();
    expect(region()).toHaveTextContent("Tanlanganlar qidiruvda yashirin, lekin tanlangan qoladi");
    expect(within(region()).queryByRole("button", { name: /Ko'rinayotgan/ })).toBeNull();
    expect(within(region()).getByRole("button", { name: "Tanlovni bekor qilish" })).toBeEnabled();
    expect(screen.getByText("0 ta ko'rsatilmoqda · 3 tadan")).toBeInTheDocument();

    // Maydondagi × va EmptyState tugmasi — ikkalasi «Qidiruvni tozalash».
    const clears = screen.getAllByRole("button", { name: "Qidiruvni tozalash" });
    expect(clears).toHaveLength(2);
    await user.click(clears[1]);
    expect(onValueChange).toHaveBeenLastCalledWith("");
  });

  it("«Qidiruvni tozalash» (bo'sh holat) dan keyin fokus qidiruv maydoniga qaytadi", async () => {
    const user = userEvent.setup();
    const inputRef = createRef<HTMLInputElement>();
    renderWithProviders(
      <OrdersTable
        {...base}
        searchInputRef={inputRef}
        search={search({ value: "Dilshod", active: true, visible: [] })}
      />,
    );
    await user.click(screen.getAllByRole("button", { name: "Qidiruvni tozalash" })[1]);
    expect(screen.getByRole("searchbox", { name: "Pochtadagi buyurtmalarni qidirish" })).toHaveFocus();
  });

  it("jonli hudud bitta va doimiy: natijadan «topilmadi» ga o'tganda o'sha element matni almashadi", async () => {
    const user = userEvent.setup();
    const stages = [
      search(),
      search({ value: "Mijoz 103", active: true, visible: [ORDERS[2]] }),
      search({ value: "Dilshod", active: true, visible: [] }),
    ];
    const Harness = () => {
      const [stage, setStage] = useState(0);
      return (
        <>
          <button type="button" onClick={() => setStage((value) => value + 1)}>
            keyingi
          </button>
          <OrdersTable {...base} search={stages[stage]} />
        </>
      );
    };
    renderWithProviders(<Harness />);
    const status = screen.getByTestId("mail-search-status");
    expect(status).toHaveAttribute("role", "status");
    expect(status.textContent).toBe("");

    await user.click(screen.getByRole("button", { name: "keyingi" }));
    expect(screen.getByTestId("mail-search-status")).toBe(status);
    expect(status).toHaveTextContent("«Mijoz 103» bo'yicha 1 ta buyurtma topildi");

    await user.click(screen.getByRole("button", { name: "keyingi" }));
    expect(screen.getByTestId("mail-search-status")).toBe(status);
    expect(status).toHaveTextContent("«Dilshod» bo'yicha buyurtma topilmadi");
  });

  it("holat qatori jadvalga QO'LLANGAN so'rovni ko'rsatadi (`query`), maydon esa qoralamani (`value`)", () => {
    renderWithProviders(
      <OrdersTable
        {...base}
        search={search({ value: "Mijoz 1034", query: "Mijoz 103", active: true, visible: [ORDERS[2]] })}
      />,
    );
    expect(screen.getByRole("searchbox", { name: "Pochtadagi buyurtmalarni qidirish" })).toHaveValue("Mijoz 1034");
    expect(screen.getByTestId("mail-search-status")).toHaveTextContent("«Mijoz 103» bo'yicha 1 ta buyurtma topildi");
  });

  it("takroriy raqam: «Takroriy raqam» belgisi (maslahat bilan), qatorda ogohlantirish chizig'i, banner sarlavha ostida", () => {
    renderWithProviders(
      <OrdersTable
        {...base}
        search={search()}
        alert={<div role="note">banner</div>}
        duplicateNote={(item) => (item.id === "102" ? "Shu raqamga yana: №EL-100103" : null)}
      />,
    );
    const badge = within(table()).getByText("Takroriy raqam");
    expect(badge.closest("[title]")).toHaveAttribute("title", "Shu raqamga yana: №EL-100103");
    // Maketdagi oddiy `.el-badge` (24 px), kichik emas.
    expect(badge.closest("[title]")).toHaveClass("h-6");
    expect(within(table()).getAllByText("Takroriy raqam")).toHaveLength(1);
    const row = within(table()).getByRole("checkbox", { name: "№EL-100102 ni tanlash" }).closest("tr")!;
    expect(row.className).toContain("shadow-[inset_3px_0_0_var(--color-warning)]");
    expect(screen.getByRole("note")).toHaveTextContent("banner");
  });

  describe("telefon (< 768)", () => {
    const original = window.matchMedia;
    beforeEach(() => {
      window.matchMedia = ((query: string) => ({
        matches: query.includes("max-width: 767px"),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })) as typeof window.matchMedia;
    });
    afterEach(() => {
      window.matchMedia = original;
    });

    it("kartada «Takroriy raqam» badge'lar qatorida va chiziq", () => {
      renderWithProviders(
        <OrdersTable
          {...base}
          search={search()}
          duplicateNote={(item) => (item.id === "101" ? "Shu raqamga yana: №EL-100102" : null)}
        />,
      );
      expect(screen.queryByRole("table")).toBeNull();
      expect(screen.getAllByText("Takroriy raqam")).toHaveLength(1);
      const card = screen.getByRole("checkbox", { name: "№EL-100101 ni tanlash" }).closest("li")!;
      expect(card.className).toContain("[li&]:shadow-[inset_3px_0_0_var(--color-warning)]");
    });
  });
});

/**
 * Kuryer: «Bu buyurtma kelmagan — qaytarish so'rovi» (opt-in `onRequestReturn`; maket yo'q — eng yaqini
 * `courier-orders-pending`). Jadvalda qator amallarida chop etishdan oldin, telefonda kartaning ostida.
 */
describe("OrdersTable — «kelmagan» qaytarish so'rovi (kuryer)", () => {
  const ON_ROAD = [order("101", { status: "on the road" }), order("102", { status: "on the road" })];
  const courierProps = {
    ...base,
    orders: ON_ROAD,
    orderHref: null,
    cardVariant: "courier" as const,
    onPrintOne: vi.fn(),
    printLabel: (item: PostOrder) => `№EL-${Number(item.id) + 100000} yorlig'ini chop etish`,
  };

  it("jadval: «Kelmadi» / «Kelmagan — qaytarish» chop etishdan oldin; bosilsa — `onRequestReturn`, tanlov emas", async () => {
    const user = userEvent.setup();
    const onRequestReturn = vi.fn();
    const onToggleOne = vi.fn();
    renderWithProviders(
      <OrdersTable {...courierProps} onToggleOne={onToggleOne} onRequestReturn={onRequestReturn} />,
    );
    expect(headers().at(-1)).toBe("Amallar");
    const button = within(table()).getByRole("button", { name: "№EL-100101 kelmagan — qaytarish so'rovi" });
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(within(button).getByText("Kelmadi")).toHaveClass("lg:hidden");
    expect(within(button).getByText("Kelmagan — qaytarish")).toHaveClass("max-lg:hidden");
    const cell = button.closest("td")!;
    const buttons = within(cell).getAllByRole("button");
    expect(buttons.map((item) => item.getAttribute("aria-label") ?? item.textContent)).toEqual([
      "№EL-100101 kelmagan — qaytarish so'rovi",
      "№EL-100101 yorlig'ini chop etish",
    ]);
    // Matnli tugma — ustun qat'iy 56 px emas.
    expect(within(table()).getAllByRole("columnheader").at(-1)).toHaveClass("w-px");

    await user.click(button);
    expect(onRequestReturn).toHaveBeenCalledWith(expect.objectContaining({ id: "101" }));
    expect(onToggleOne).not.toHaveBeenCalled();
  });

  it("so'rov yurmoqda: shu qator tugmasi yuklanmoqda, qolganlari o'chiq; prop'siz — tugma yo'q", () => {
    const { unmount } = renderWithProviders(
      <OrdersTable {...courierProps} onRequestReturn={vi.fn()} requestingOrderId="101" requestReturnDisabled />,
    );
    expect(screen.getByRole("button", { name: "№EL-100101 kelmagan — qaytarish so'rovi" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "№EL-100102 kelmagan — qaytarish so'rovi" })).toBeDisabled();
    unmount();

    renderWithProviders(<OrdersTable {...courierProps} />);
    expect(screen.queryAllByRole("button", { name: /kelmagan — qaytarish so'rovi/ })).toHaveLength(0);
    expect(within(table()).getAllByRole("columnheader").at(-1)).toHaveClass("w-14");
  });

  describe("telefon (< 768)", () => {
    const original = window.matchMedia;
    beforeEach(() => {
      window.matchMedia = ((query: string) => ({
        matches: query.includes("max-width: 767px"),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })) as typeof window.matchMedia;
    });
    afterEach(() => {
      window.matchMedia = original;
    });

    it("kartaning ostida to'liq kenglikda «Bu buyurtma kelmagan — qaytarish so'rovi»; o'ngda faqat chop etish", async () => {
      const user = userEvent.setup();
      const onRequestReturn = vi.fn();
      const onToggleOne = vi.fn();
      renderWithProviders(
        <OrdersTable {...courierProps} onToggleOne={onToggleOne} onRequestReturn={onRequestReturn} />,
      );
      expect(screen.queryByRole("table")).toBeNull();
      const button = screen.getByRole("button", { name: "№EL-100101: bu buyurtma kelmagan — qaytarish so'rovi" });
      expect(button).toHaveTextContent(/^Bu buyurtma kelmagan — qaytarish so'rovi$/);
      expect(button).toHaveClass("w-full");
      const card = screen.getByRole("checkbox", { name: "№EL-100101 ni tanlash" }).closest("li")!;
      expect(within(card).getAllByRole("button").map((item) => item.getAttribute("aria-label"))).toEqual([
        "№EL-100101 yorlig'ini chop etish",
        "№EL-100101: bu buyurtma kelmagan — qaytarish so'rovi",
      ]);
      expect(within(card).queryByRole("button", { name: "№EL-100101 kelmagan — qaytarish so'rovi" })).toBeNull();

      await user.click(button);
      expect(onRequestReturn).toHaveBeenCalledWith(expect.objectContaining({ id: "101" }));
      expect(onToggleOne).not.toHaveBeenCalled();
    });
  });
});

describe("OrdersTable — Bosh ofis jo'natishi: faqat skan bilan tanlash (ZQ5cb1KC)", () => {
  it("⭐ TC4: «Barchasini tanlash» yo'q; tanlanmagan qatorda o'chiq belgi «skanerlang»; qator bosish tanlamaydi", async () => {
    const user = userEvent.setup();
    const onToggleOne = vi.fn();
    const onToggleAll = vi.fn();
    renderWithProviders(
      <OrdersTable
        {...base}
        scanOnlySelection
        selectedIds={new Set(["101"])}
        someSelected
        onToggleOne={onToggleOne}
        onToggleAll={onToggleAll}
        onClearSelection={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /Barchasini tanlash/ })).toBeNull();
    const locked = within(table()).getByRole("checkbox", { name: "№EL-100102 — tanlash uchun QR'ni skanerlang" });
    expect(locked).toBeDisabled();
    expect(locked).not.toBeChecked();

    // Tanlanmagan qatorni bosish — hech narsa; tanlanganini bosish — tanlovdan chiqarish.
    await user.click(within(table()).getByText("Mijoz 102"));
    expect(onToggleOne).not.toHaveBeenCalled();
    await user.click(within(table()).getByText("Mijoz 101"));
    expect(onToggleOne).toHaveBeenCalledWith("101");

    // Sarlavha belgisi faqat tanlovdan chiqaradi (onToggleAll — «hammasini tanlash» — chaqirilmaydi).
    onToggleOne.mockClear();
    await user.click(within(table()).getByRole("checkbox", { name: "Tanlanganlarni tanlovdan chiqarish" }));
    expect(onToggleAll).not.toHaveBeenCalled();
    expect(onToggleOne).toHaveBeenCalledTimes(1);
    expect(onToggleOne).toHaveBeenCalledWith("101");
  });

  it("⭐ TC4: tanlov bo'sh — izoh «faqat QR skan bilan»; superadmin rejimida (prop'siz) «Barchasini tanlash» bor", () => {
    const { unmount } = renderWithProviders(<OrdersTable {...base} scanOnlySelection onClearSelection={vi.fn()} />);
    expect(screen.getByText(/Buyurtma faqat QR skan bilan tanlanadi/)).toBeInTheDocument();
    unmount();

    renderWithProviders(<OrdersTable {...base} onClearSelection={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Barchasini tanlash/ })).toBeInTheDocument();
  });

  it("⭐ TC6: avval qoldirilgan buyurtma — «Qoldirilgan: sabab · sana» belgisi (izoh — maslahatda)", () => {
    renderWithProviders(
      <OrdersTable
        {...base}
        orders={[
          order("101", {
            left_behind: {
              order_id: "101",
              reason: "other",
              note: "Qop yirtilgan",
              first_left_at: "2026-12-24T07:30:00.000Z",
            },
          }),
          order("102"),
        ]}
      />,
    );
    const badges = within(table()).getAllByTestId("post-order-left-behind");
    expect(badges).toHaveLength(1);
    expect(badges[0]).toHaveTextContent(/^Qoldirilgan: Boshqa \(izoh\) · /);
    expect(badges[0]).toHaveAttribute("title", "Qop yirtilgan");
  });
});
