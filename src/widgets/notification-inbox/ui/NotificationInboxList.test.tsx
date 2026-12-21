import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";

const mocks = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("../../../shared/api/instance", () => ({
  api: { get: mocks.get, patch: mocks.patch, delete: mocks.delete },
}));

import NotificationInboxList from "./NotificationInboxList";

/**
 * INBOX FILTRLARI (n1sNvGLn) + dizayn v2 ro'yxati (maket `common-inbox`): kategoriya chiplari (o'qilmagan sanoq
 * bilan), "Faqat muhim", URL holati, sahifa 1 ga qaytishi, bo'sh filtr holati, telefondagi «Filtrlar» varaqasi,
 * qator amallari (o'qildi, «…» menyusi, o'chirish tasdig'i).
 */

const note = (id: number, over: Record<string, unknown> = {}) => ({
  id: String(id),
  type: "order.sold",
  category: "order",
  priority: "normal",
  title: `Xabar ${id}`,
  body: null,
  data: null,
  link: null,
  is_read: false,
  read_at: null,
  created_at: "2026-10-06T10:00:00Z",
  ...over,
});

const counts = {
  categories: {
    order: { total: 30, unread: 12 },
    finance: { total: 4, unread: 3 },
    branch: { total: 0, unread: 0 },
    logistics: { total: 0, unread: 0 },
    account: { total: 0, unread: 0 },
    system: { total: 1, unread: 0 },
    marketing: { total: 0, unread: 0 },
  },
  unread: 15,
  important_unread: 2,
};

let listItems: unknown[] = [];
let countsReply: unknown = { statusCode: 200, data: counts };

const listCalls = () =>
  mocks.get.mock.calls
    .filter(([url]) => url === "notifications/inbox")
    .map(([, cfg]) => (cfg as { params: Record<string, unknown> }).params);

const Probe = () => {
  const location = useLocation();
  return (
    <>
      <span data-testid="search">{location.search}</span>
      <span data-testid="path">{location.pathname}</span>
    </>
  );
};

const open = (route = "/inbox") =>
  renderWithProviders(
    <>
      <NotificationInboxList />
      <Probe />
    </>,
    { route },
  );

const categoryGroup = () => screen.getAllByRole("group", { name: "Kategoriya" })[0];

beforeEach(() => {
  listItems = Array.from({ length: 10 }, (_, i) => note(i + 1));
  countsReply = { statusCode: 200, data: counts };
  mocks.get.mockReset();
  mocks.get.mockImplementation((url: string) => {
    if (url === "notifications/inbox/counts") return Promise.resolve({ data: countsReply });
    if (url === "notifications/inbox")
      return Promise.resolve({
        data: {
          data: {
            items: listItems,
            unread: 15,
            meta: { page: 1, limit: 10, total: 60, totalPages: 6 },
          },
        },
      });
    return Promise.resolve({ data: { data: {} } });
  });
  mocks.patch.mockReset().mockResolvedValue({ data: { data: {} } });
  mocks.delete.mockReset().mockResolvedValue({ data: { data: {} } });
});

describe("Inbox filtrlari (n1sNvGLn)", () => {
  it("kategoriya chiplari backend sanog'i bilan — shu kategoriyadagi O'QILMAGANLAR", async () => {
    open();
    await screen.findByText("Xabar 1");
    await waitFor(() =>
      expect(
        within(categoryGroup()).getByRole("button", { name: /Buyurtma\s*12 ta o'qilmagan/ }),
      ).toBeInTheDocument(),
    );
    expect(within(categoryGroup()).getByRole("button", { name: /Moliya\s*3/ })).toBeInTheDocument();
    expect(
      within(categoryGroup()).getByRole("button", { name: /Barchasi\s*15/ }),
    ).toBeInTheDocument();
    // O'qilmagani 0 bo'lgan kategoriyada raqam yo'q (maket).
    expect(within(categoryGroup()).getByRole("button", { name: "Logistika" })).toBeInTheDocument();
  });

  it("tablar sonlari: «Barchasi» — butun inbox, «O'qilmagan» — o'qilmaganlar", async () => {
    open();
    const tabs = await screen.findByRole("tablist", { name: "O'qilganlik bo'yicha" });
    await waitFor(() =>
      expect(within(tabs).getByRole("tab", { name: /Barchasi\s*35/ })).toBeInTheDocument(),
    );
    expect(within(tabs).getByRole("tab", { name: /O'qilmagan\s*15/ })).toBeInTheDocument();
  });

  it("chip bosilganda so'rovga `category=` ketadi va URL ga yoziladi", async () => {
    open();
    await screen.findByText("Xabar 1");
    fireEvent.click(within(categoryGroup()).getByRole("button", { name: /^Moliya/ }));
    await waitFor(() =>
      expect(listCalls().at(-1)).toMatchObject({ category: "finance", page: 1, limit: 10 }),
    );
    expect(screen.getByTestId("search").textContent).toContain("category=finance");
  });

  it("sahifa 3 da turib kategoriya almashtirilsa sahifa 1 ga qaytadi", async () => {
    open();
    await screen.findByText("Xabar 1");
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Sahifalar" })).getByRole("button", {
        name: "3",
      }),
    );
    await waitFor(() => expect(listCalls().at(-1)).toMatchObject({ page: 3 }));
    fireEvent.click(within(categoryGroup()).getByRole("button", { name: /^Buyurtma/ }));
    await waitFor(() => expect(listCalls().at(-1)).toMatchObject({ page: 1, category: "order" }));
  });

  it("2026-12-19 FE-19: kategoriya tanlansa tab sonlari shu kategoriyaniki", async () => {
    open("/inbox?category=finance");
    const tabs = await screen.findByRole("tablist", { name: "O'qilganlik bo'yicha" });
    await waitFor(() =>
      expect(within(tabs).getByRole("tab", { name: /Barchasi\s*4/ })).toBeInTheDocument(),
    );
    expect(within(tabs).getByRole("tab", { name: /O'qilmagan\s*3/ })).toBeInTheDocument();
  });

  it("2026-12-19 FE-20: sahifa raqami URL'da — qaytganda o'sha sahifa", async () => {
    open();
    await screen.findByText("Xabar 1");
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Sahifalar" })).getByRole("button", {
        name: "3",
      }),
    );
    await waitFor(() => expect(screen.getByTestId("search").textContent).toContain("page=3"));
    fireEvent.click(within(categoryGroup()).getByRole("button", { name: /^Buyurtma/ }));
    await waitFor(() => expect(screen.getByTestId("search").textContent).not.toContain("page="));
  });

  it("2026-12-19 FE-20: `/inbox?page=4` bilan ochilsa 4-sahifa so'raladi", async () => {
    open("/inbox?page=4");
    await waitFor(() => expect(listCalls().at(-1)).toMatchObject({ page: 4 }));
  });

  it("2026-12-19 FE-9: sahifa diapazondan chiqsa (oxirgi qator o'chdi) — oxirgi mavjud sahifaga", async () => {
    mocks.get.mockImplementation((url: string, cfg?: { params?: { page?: number } }) => {
      if (url === "notifications/inbox/counts") return Promise.resolve({ data: countsReply });
      if (url === "notifications/inbox") {
        const page = cfg?.params?.page ?? 1;
        return Promise.resolve({
          data: {
            data: {
              items: page > 2 ? [] : [note(page * 100)],
              unread: 15,
              meta: { page, limit: 10, total: 11, totalPages: 2 },
            },
          },
        });
      }
      return Promise.resolve({ data: { data: {} } });
    });
    open("/inbox?page=3");
    await screen.findByText("Xabar 200");
    expect(screen.getByTestId("search").textContent).toContain("page=2");
    expect(screen.queryByText("Xabar 300")).not.toBeInTheDocument();
  });

  it("«O'qilmagan» tabi `unread=1` va `is_read=false`", async () => {
    open();
    await screen.findByText("Xabar 1");
    await userEvent.click(screen.getByRole("tab", { name: /O'qilmagan/ }));
    await waitFor(() => expect(listCalls().at(-1)).toMatchObject({ is_read: false, page: 1 }));
    expect(screen.getByTestId("search").textContent).toContain("unread=1");
  });

  it("URL `/inbox?category=finance&unread=1` bilan ochilsa filtr holati tiklanadi", async () => {
    open("/inbox?category=finance&unread=1");
    await waitFor(() =>
      expect(listCalls().at(-1)).toMatchObject({ category: "finance", is_read: false }),
    );
    expect(await within(categoryGroup()).findByRole("button", { name: /^Moliya/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("tab", { name: /O'qilmagan/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("sanoq kelmasa chipda raqam CHIQMAYDI (0 yozilmaydi)", async () => {
    countsReply = { statusCode: 500, data: null };
    open();
    await screen.findByText("Xabar 1");
    const chip = within(categoryGroup()).getByRole("button", { name: /^Buyurtma/ });
    expect(chip.textContent).toBe("Buyurtma");
  });

  it('"Faqat muhim" yoqilsa `important=true` yuboriladi', async () => {
    open();
    await screen.findByText("Xabar 1");
    const toggle = screen.getByRole("switch", { name: /Faqat muhim/ });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    await waitFor(() => expect(listCalls().at(-1)).toMatchObject({ important: true, page: 1 }));
    expect(screen.getByTestId("search").textContent).toContain("important=1");
    expect(screen.getByRole("switch", { name: /Faqat muhim/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("⭐ o'qilmagan muhimlar — ro'yxat tepasida «N ta muhim xabar o'qilmagan», «Ko'rish» aynan shularni ochadi (kategoriya olinadi)", async () => {
    open("/inbox?category=order&page=3");
    expect(await screen.findByText("2 ta muhim xabar o'qilmagan")).toBeInTheDocument();
    // Son telefonda ham ko'rinadi (ilgari `max-md:hidden` edi).
    const badge = within(screen.getByRole("switch", { name: /Faqat muhim/ })).getByText("2");
    expect(badge.className).not.toContain("hidden");

    fireEvent.click(screen.getByRole("button", { name: "Ko'rish" }));
    await waitFor(() => expect(listCalls().at(-1)).toMatchObject({ important: true, is_read: false, page: 1 }));
    expect(listCalls().at(-1)?.category).toBeUndefined();
    const params = new URLSearchParams(screen.getByTestId("search").textContent ?? "");
    expect(Object.fromEntries(params)).toEqual({ important: "1", unread: "1" });
    expect(screen.queryByText("2 ta muhim xabar o'qilmagan")).not.toBeInTheDocument();
  });

  it("o'qilmagan muhim yo'q yoki sanoq kelmadi — qator chiqmaydi", async () => {
    countsReply = { statusCode: 200, data: { ...counts, important_unread: 0 } };
    open();
    await waitFor(() => expect(within(categoryGroup()).getByRole("button", { name: /Moliya\s*3/ })).toBeInTheDocument());
    expect(screen.queryByText(/muhim xabar o'qilmagan/)).not.toBeInTheDocument();
  });

  it('filtr natijasi bo\'sh — "Filtrni tozalash" hammasini qaytaradi', async () => {
    listItems = [];
    open("/inbox?category=marketing&important=1");
    expect(await screen.findByText("Bu filtr bo'yicha hech narsa yo'q")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Filtrni tozalash/ }));
    await waitFor(() => expect(screen.getByTestId("search").textContent).toBe(""));
    expect(listCalls().at(-1)).not.toHaveProperty("category", "marketing");
  });

  it("filtrsiz bo'sh inbox — «Bildirishnomalar yo'q»", async () => {
    listItems = [];
    open();
    expect(await screen.findByText("Bildirishnomalar yo'q")).toBeInTheDocument();
  });

  it("telefon: «Filtrlar» varaqasida kategoriya tanlanadi va «Natijalarni ko'rsatish» bilan qo'llanadi", async () => {
    open();
    await screen.findByText("Xabar 1");
    await userEvent.click(screen.getByRole("button", { name: "Filtrlar" }));
    const sheet = await screen.findByRole("dialog", { name: "Filtrlar" });
    await userEvent.click(within(sheet).getByRole("button", { name: /^Moliya/ }));
    // Qoralama: «ko'rsatish» bosilmaguncha URL o'zgarmaydi.
    expect(screen.getByTestId("search").textContent).toBe("");
    await userEvent.click(within(sheet).getByRole("button", { name: "Natijalarni ko'rsatish" }));
    await waitFor(() =>
      expect(screen.getByTestId("search").textContent).toContain("category=finance"),
    );
    expect(listCalls().at(-1)).toMatchObject({ category: "finance", page: 1 });
    expect(await screen.findByRole("button", { name: "Filtrlar (1)" })).toBeInTheDocument();
  });
});

describe("Inbox qatori — amallar", () => {
  it("o'qilmagan qatorda «O'qilgan deb belgilash» → PATCH read", async () => {
    open();
    await screen.findByText("Xabar 1");
    const [first] = screen.getAllByRole("button", { name: "O'qilgan deb belgilash" });
    await userEvent.click(first);
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith("notifications/inbox/1/read", { read: true }),
    );
  });

  it("«…» menyusi: o'chirish tasdiq oynasi orqali, so'ng xabar", async () => {
    open();
    await screen.findByText("Xabar 1");
    const [menuButton] = screen.getAllByRole("button", { name: "Bildirishnoma amallari" });
    await userEvent.click(menuButton);
    const menu = await screen.findByRole("menu", { name: "Bildirishnoma amallari" });
    expect(
      within(menu).getByRole("menuitem", { name: "O'qilgan deb belgilash" }),
    ).toBeInTheDocument();
    await userEvent.click(within(menu).getByRole("menuitem", { name: "O'chirish" }));

    const dialog = await screen.findByRole("alertdialog", {
      name: "Bildirishnomani o'chirmoqchimisiz?",
    });
    expect(mocks.delete).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "O'chirish" }));
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith("notifications/inbox/1"));
    expect(await screen.findByText("Bildirishnoma o'chirildi")).toBeInTheDocument();
  });

  it("⭐ 2026-12-21: qator bosilsa — SHU xabar ochiladi (`/inbox/:id` + joriy filtrlar), havolaga o'tilmaydi", async () => {
    listItems = [note(7, { link: "/orders/edit/7", title: "Buyurtma 7 sotildi" })];
    open("/inbox?category=order&page=2");
    // Haqiqiy havola — yangi tabda ham ochsa bo'ladi.
    const row = await screen.findByRole("link", { name: /Buyurtma 7 sotildi/ });
    expect(row).toHaveAttribute("href", "/inbox/7?category=order&page=2");
    await userEvent.click(row);
    expect(screen.getByTestId("path").textContent).toBe("/inbox/7");
    expect(screen.getByTestId("search").textContent).toBe("?category=order&page=2");
    // O'qilgan qilish — tafsilotning o'zida (`NotificationDetail`).
    expect(mocks.patch).not.toHaveBeenCalled();
  });

  it("havolasiz, tashqi yoki nisbiy havolali xabar ham ochiladi — o'qish uchun (havola tugmasi tafsilotda bo'lmaydi)", async () => {
    listItems = [
      note(21, { link: "https://evil.example/x", title: "Tashqi havola" }),
      note(22, { link: "orders/1", title: "Nisbiy havola" }),
      note(23, { link: null, title: "Havolasiz" }),
    ];
    open();
    expect(await screen.findByRole("link", { name: /Tashqi havola/ })).toHaveAttribute("href", "/inbox/21");
    expect(screen.getByRole("link", { name: /Nisbiy havola/ })).toHaveAttribute("href", "/inbox/22");
    expect(screen.getByRole("link", { name: /Havolasiz/ })).toHaveAttribute("href", "/inbox/23");
  });

  it("AI maslahatchi ogohlantirishi (`ai.advisor_alert`, BE-5 §9) — «Shoshilinch», qator avval xabarning o'zini ochadi", async () => {
    listItems = [
      note(9, {
        type: "ai.advisor_alert",
        category: "finance",
        priority: "critical",
        title: "Jiddiy ogohlantirish · Chekda farq bor",
        body: "Urgut filiali · yoqilg'i: kiritilgan 320 000 so'm, chekda 302 000 so'm (−18 000 so'm).",
        link: "/ai-assistant?tab=alerts&alert=1045",
        data: { alert_id: "1045", rule_key: "R7", severity: "critical", variant: "receipt", subject_name: "Urgut filiali" },
      }),
    ];
    open();
    const row = await screen.findByRole("link", { name: /Jiddiy ogohlantirish · Chekda farq bor/ });
    expect(within(row).getByText("Shoshilinch")).toBeInTheDocument();
    expect(row).toHaveAttribute("href", "/inbox/9");
  });

  it("matndagi qator ko'chishlari saqlanadi (`\\n` bir qatorga qo'shilmaydi); ro'yxatda 2 qator — to'liq matn tafsilotda", async () => {
    const body =
      "Buyurtma EL-100616 sotildi.\nKuryer Ali 5 000 so'm qo'shimcha xarajat yozdi.\nSabab: Mijoz manzilni o'zgartirdi\nXarajat balansingizdan yechildi — marketingiz uchun tasdiq talab qilinmaydi.";
    listItems = [note(11, { type: "order.extra_cost_charged", priority: "high", title: "Qo'shimcha xarajat yozildi", body })];
    open();
    const text = await screen.findByText((_, el) => el?.tagName === "SPAN" && el.textContent === body);
    expect(text).toHaveClass("whitespace-pre-line");
    expect(text).toHaveClass("line-clamp-2");
  });

  it("muhimlik badge'i: critical — «Shoshilinch», high — «Muhim» («Faqat muhim» filtri ikkalasini oladi); o'qilgan qatorda o'qildi tugmasi yo'q", async () => {
    listItems = [
      note(1, { priority: "critical", title: "Kassa qoldig'i" }),
      note(2, { priority: "high", title: "Bekor qilindi", is_read: true }),
    ];
    open();
    await screen.findByText("Kassa qoldig'i");
    expect(screen.getByText("Shoshilinch")).toBeInTheDocument();
    expect(screen.getByText("Muhim")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "O'qilgan deb belgilash" })).toHaveLength(1);
  });
});

describe("Inbox bo'limlari (2026-12-21): «Yangi» va «Avvalgilar» kunlar bo'yicha", () => {
  const at = (daysAgo: number, hour = 12) => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour, 0, 0).toISOString();
  };
  const headings = () => screen.getAllByRole("heading").map((heading) => heading.textContent);
  const rowTitles = () => screen.getAllByRole("link").map((link) => link.textContent?.match(/Xabar \d+/)?.[0]);

  it("sahifa ichida avval o'qilmaganlar, keyin o'qilganlar «Bugun» / «Kecha» / sana bo'yicha — sahifalararo qayta tartib yo'q", async () => {
    listItems = [
      note(1, { is_read: true, created_at: at(0, 15) }),
      note(2, { is_read: false, created_at: at(0, 14) }),
      note(3, { is_read: true, created_at: at(1) }),
      note(4, { is_read: false, created_at: at(5) }),
      note(5, { is_read: true, created_at: at(5) }),
    ];
    open();
    await screen.findByText("Xabar 1");
    const old = new Date(at(5));
    const oldLabel = `${String(old.getDate()).padStart(2, "0")}.${String(old.getMonth() + 1).padStart(2, "0")}.${old.getFullYear()}`;
    expect(headings()).toEqual(["Yangi", "Avvalgilar", "Bugun", "Kecha", oldLabel]);
    expect(rowTitles()).toEqual(["Xabar 2", "Xabar 4", "Xabar 1", "Xabar 3", "Xabar 5"]);
    expect(screen.getByRole("region", { name: "Yangi" })).toHaveTextContent("Xabar 2");
  });

  it("faqat o'qilmaganlar — sarlavhasiz (ajratadigan narsa yo'q); faqat o'qilganlar — faqat kun sarlavhalari", async () => {
    listItems = [note(1), note(2)];
    const view = open();
    await screen.findByText("Xabar 1");
    expect(screen.queryAllByRole("heading")).toHaveLength(0);
    view.unmount();

    listItems = [note(3, { is_read: true, created_at: at(0) }), note(4, { is_read: true, created_at: at(0) })];
    open();
    await screen.findByText("Xabar 3");
    expect(headings()).toEqual(["Bugun"]);
  });

  it("«O'qilmagan» tabida bo'lim sarlavhalari yo'q", async () => {
    listItems = [note(1), note(2, { is_read: true, created_at: at(0) })];
    open("/inbox?unread=1");
    await screen.findByText("Xabar 1");
    expect(screen.queryAllByRole("heading")).toHaveLength(0);
    expect(rowTitles()).toEqual(["Xabar 1", "Xabar 2"]);
  });
});
