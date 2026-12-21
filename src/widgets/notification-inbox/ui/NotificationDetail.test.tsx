import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import { queryKeys } from "../../../shared/config/queryKeys";
import { INBOX_LIST_ORIGIN } from "../../../entities/notification-inbox";

const mocks = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("../../../shared/api/instance", () => ({
  api: { get: mocks.get, patch: mocks.patch, delete: mocks.delete },
}));

import NotificationDetailRoute from "./NotificationDetailRoute";
import NotificationInboxList from "./NotificationInboxList";

/**
 * BILDIRISHNOMA TAFSILOTI (`/inbox/:id`, 2026-12-21). Ega: «bildirishnomani bosib uni o'zini to'liq o'qib bo'lmayapti —
 * boshqa joyga yo'naltirvoryapti». Tafsilot: to'liq matn, kategoriya, muhimlik, aniq vaqt, birlashtirilgan hodisalar
 * soni; ochilishi bilan o'qilgan; havolaga o'tish — asosiy tugma; «O'qilmagan deb belgilash», «O'chirish»; topilmadi va
 * xato holatlari; kompyuterda oyna (ro'yxat orqada), telefonda to'liq ekran «←» bilan.
 */

const BODY =
  "Buyurtma EL-100616 sotildi.\nKuryer Ali 5 000 so'm qo'shimcha xarajat yozdi.\nSabab: Mijoz manzilni o'zgartirdi\nXarajat balansingizdan yechildi — marketingiz uchun tasdiq talab qilinmaydi.";

const note = (id: number, over: Record<string, unknown> = {}) => ({
  id: String(id),
  type: "order.extra_cost_charged",
  category: "order",
  priority: "high",
  title: `Xabar ${id}`,
  body: BODY,
  data: null,
  link: `/orders/edit/${id}`,
  is_read: false,
  read_at: null,
  created_at: "2026-10-06T14:05:00Z",
  ...over,
});

let listItems: unknown[] = [];
let detail: (id: string) => Promise<unknown>;

const envelope = (data: unknown) => Promise.resolve({ data: { statusCode: 200, message: "ok", data } });
const httpError = (status: number) => Object.assign(new Error(String(status)), { response: { status } });
const detailCalls = (id: string) => mocks.get.mock.calls.filter(([url]) => url === `notifications/inbox/${id}`);

const Probe = () => {
  const location = useLocation();
  return (
    <>
      <span data-testid="path">{location.pathname}</span>
      <span data-testid="search">{location.search}</span>
    </>
  );
};

const open = (route: string | { pathname: string; search?: string; state?: unknown } = "/inbox/7") =>
  renderWithProviders(
    <>
      <Routes>
        <Route
          path="/inbox"
          element={
            <>
              <NotificationInboxList />
              <NotificationDetailRoute />
            </>
          }
        >
          <Route path=":id" element={null} />
        </Route>
        <Route path="/orders/edit/:id" element={<div>buyurtma-sahifasi</div>} />
        <Route path="/ai-assistant" element={<div>ai-sahifasi</div>} />
      </Routes>
      <Probe />
    </>,
    { route },
  );

const originalMatchMedia = window.matchMedia;
const setPhone = (phone: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: phone && query === "(max-width: 767px)",
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
};

beforeEach(() => {
  setPhone(false);
  listItems = [note(1, { is_read: true })];
  detail = (id) => envelope(note(Number(id)));
  mocks.get.mockReset();
  mocks.get.mockImplementation((url: string) => {
    if (url === "notifications/inbox/counts") return envelope(null);
    if (url === "notifications/inbox") {
      return envelope({ items: listItems, unread: 0, meta: { page: 1, limit: 10, total: listItems.length, totalPages: 1 } });
    }
    const match = /^notifications\/inbox\/([^/]+)$/.exec(url);
    if (match) return detail(decodeURIComponent(match[1]));
    return envelope({});
  });
  mocks.patch.mockReset().mockResolvedValue({ data: { data: {} } });
  mocks.delete.mockReset().mockResolvedValue({ data: { data: {} } });
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe("Bildirishnoma tafsiloti — o'qish", () => {
  it("⭐ to'g'ridan-to'g'ri ochilsa (push, toast): serverdan oladi — to'liq matn (kesilmagan), kategoriya, «Muhim», aniq vaqt; o'qilgan bo'ladi", async () => {
    const { queryClient } = open("/inbox/7");
    queryClient.setQueryData(queryKeys.notificationsInbox.unreadCount, { unread: 4, important_unread: 2 });

    const dialog = await screen.findByRole("dialog", { name: "Xabar 7" });
    const body = within(dialog).getByText((_, el) => el?.tagName === "P" && el.textContent === BODY);
    expect(body).toHaveClass("whitespace-pre-line");
    expect(body.className).not.toMatch(/line-clamp/);
    expect(within(dialog).getByText("Buyurtma")).toBeInTheDocument();
    expect(within(dialog).getByText("Muhim")).toBeInTheDocument();
    const time = within(dialog).getByText((_, el) => el?.tagName === "TIME");
    expect(time).toHaveAttribute("dateTime", "2026-10-06T14:05:00Z");
    expect(time.textContent).toMatch(/^06\.10\.2026, \d{2}:05$/);
    // Ro'yxat keshida yo'q — serverdan (`GET notifications/inbox/7`).
    expect(detailCalls("7").length).toBeGreaterThan(0);

    // Ochilishi bilan — o'qilgan (muhimlik bilan: ikkala son ham darhol kamayadi).
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("notifications/inbox/7/read", { read: true }));
    expect(mocks.patch).toHaveBeenCalledTimes(1);
  });

  it("muhim xabar ochilganda sanoqlar server javobini kutmasdan kamayadi; «O'qilmagan deb belgilash» shu paytda aylanmaydi", async () => {
    mocks.patch.mockReturnValue(new Promise(() => undefined));
    const { queryClient } = open("/inbox/7");
    queryClient.setQueryData(queryKeys.notificationsInbox.unreadCount, { unread: 4, important_unread: 2 });
    const dialog = await screen.findByRole("dialog", { name: "Xabar 7" });
    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.notificationsInbox.unreadCount)).toEqual({ unread: 3, important_unread: 1 }),
    );
    // Avtomatik «o'qildi» so'rovi hali javobsiz — lekin bu tugmaning o'z amali emas.
    const unread = await within(dialog).findByRole("button", { name: "O'qilmagan deb belgilash" });
    expect(unread).not.toHaveAttribute("aria-busy");
  });

  it("allaqachon o'qilgan xabar — qayta yozilmaydi; «Shu turdagi 3 ta hodisa birlashtirildi»", async () => {
    detail = (id) => envelope(note(Number(id), { is_read: true, data: { count: 3 }, priority: "critical" }));
    open("/inbox/7");
    const dialog = await screen.findByRole("dialog", { name: "Xabar 7" });
    expect(within(dialog).getByText("Shu turdagi 3 ta hodisa birlashtirildi")).toBeInTheDocument();
    expect(within(dialog).getByText("Shoshilinch")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mocks.patch).not.toHaveBeenCalled();
  });

  it("⭐ asosiy tugma havola turiga qarab — «Buyurtmani ochish» → buyurtma sahifasi", async () => {
    const user = userEvent.setup();
    open("/inbox/7");
    const dialog = await screen.findByRole("dialog", { name: "Xabar 7" });
    const primary = within(dialog).getByRole("link", { name: "Buyurtmani ochish" });
    expect(primary).toHaveAttribute("href", "/orders/edit/7");
    await user.click(primary);
    expect(await screen.findByText("buyurtma-sahifasi")).toBeInTheDocument();
  });

  it.each([
    ["/cash-box?tab=history", "Kassani ochish"],
    ["/extra-costs", "Qo'shimcha xarajatlarni ochish"],
    ["/mails/12", "Pochtani ochish"],
    ["/courier-hold", "Ushlab turilganlarni ochish"],
    ["/new-orders/cancelled/4", "Bekorlarni ochish"],
    ["/ai-assistant?tab=alerts&alert=1045", "Ochish"],
  ])("havola %s → «%s»", async (link, label) => {
    detail = (id) => envelope(note(Number(id), { link }));
    open("/inbox/7");
    const dialog = await screen.findByRole("dialog", { name: "Xabar 7" });
    expect(within(dialog).getByRole("link", { name: label })).toHaveAttribute("href", link);
  });

  it.each(["/inbox", "/inbox?unread=1", "/inbox/7"])("havola qutining o'ziga (%s) — «Ochish» yo'q (oynani yopardi xolos)", async (link) => {
    detail = (id) => envelope(note(Number(id), { link }));
    open("/inbox/7");
    const dialog = await screen.findByRole("dialog", { name: "Xabar 7" });
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "O'chirish" })).toBeInTheDocument();
  });

  it("havolasiz yoki tashqi havola — asosiy tugma yo'q (faqat o'qish)", async () => {
    detail = (id) => envelope(note(Number(id), { link: id === "7" ? "https://evil.example/x" : null }));
    open("/inbox/7");
    const dialog = await screen.findByRole("dialog", { name: "Xabar 7" });
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "O'chirish" })).toBeInTheDocument();
  });
});

describe("Bildirishnoma tafsiloti — ro'yxatdan ochish va yopish", () => {
  it("⭐ quti qatori bosilsa — ro'yxat keshidagi qator darhol (so'rovsiz); Esc — ro'yxatga, filtrlar o'sha holatda", async () => {
    const user = userEvent.setup();
    mocks.patch.mockReturnValue(new Promise(() => undefined));
    listItems = [note(7, { title: "Qo'shimcha xarajat yozildi" }), note(8, { is_read: true })];
    open("/inbox?category=order");
    await user.click(await screen.findByRole("link", { name: /Qo'shimcha xarajat yozildi/ }));

    expect(await screen.findByRole("dialog", { name: "Qo'shimcha xarajat yozildi" })).toBeInTheDocument();
    expect(screen.getByTestId("path").textContent).toBe("/inbox/7");
    expect(detailCalls("7")).toHaveLength(0);

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByTestId("path").textContent).toBe("/inbox"));
    expect(screen.getByTestId("search").textContent).toBe("?category=order");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("«O'qilmagan» tabining oxirgi sahifasidagi xabar ochildi va o'qildi — tafsilot ochiqligida URL'ga tegilmaydi (belgi saqlanadi)", async () => {
    // O'qilgandan keyin bu sahifa bo'sh qoldi (jami 3 ta, 1 sahifa).
    mocks.get.mockImplementation((url: string) => {
      if (url === "notifications/inbox/counts") return envelope(null);
      if (url === "notifications/inbox") {
        return envelope({ items: [], unread: 0, meta: { page: 2, limit: 10, total: 3, totalPages: 1 } });
      }
      const match = /^notifications\/inbox\/([^/]+)$/.exec(url);
      return match ? detail(decodeURIComponent(match[1])) : envelope({});
    });
    open({ pathname: "/inbox/7", search: "?unread=1&page=2", state: INBOX_LIST_ORIGIN });
    const dialog = await screen.findByRole("dialog", { name: "Xabar 7" });
    await waitFor(() => expect(mocks.patch).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.getByTestId("path").textContent).toBe("/inbox/7");
    expect(screen.getByTestId("search").textContent).toBe("?unread=1&page=2");
    expect(dialog).toBeInTheDocument();
  });

  it("boshqa joydan ochilgan (ro'yxat tarixda yo'q) — yopilganda `/inbox`", async () => {
    const user = userEvent.setup();
    open("/inbox/7");
    const dialog = await screen.findByRole("dialog", { name: "Xabar 7" });
    await user.click(within(dialog).getByRole("button", { name: "Yopish" }));
    await waitFor(() => expect(screen.getByTestId("path").textContent).toBe("/inbox"));
  });

  it("«O'qilmagan deb belgilash» — PATCH read=false, xabar va ro'yxatga qaytish", async () => {
    const user = userEvent.setup();
    detail = (id) => envelope(note(Number(id), { is_read: true }));
    open("/inbox/7");
    const dialog = await screen.findByRole("dialog", { name: "Xabar 7" });
    await user.click(within(dialog).getByRole("button", { name: "O'qilmagan deb belgilash" }));
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("notifications/inbox/7/read", { read: false }));
    expect(await screen.findByText("O'qilmagan deb belgilandi")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("path").textContent).toBe("/inbox"));
  });

  it("«O'chirish» — tasdiq oynasi, DELETE, ro'yxatga qaytish", async () => {
    const user = userEvent.setup();
    open("/inbox/7");
    const dialog = await screen.findByRole("dialog", { name: "Xabar 7" });
    await user.click(within(dialog).getByRole("button", { name: "O'chirish" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Bildirishnomani o'chirmoqchimisiz?" });
    expect(mocks.delete).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "O'chirish" }));
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith("notifications/inbox/7"));
    expect(await screen.findByText("Bildirishnoma o'chirildi")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("path").textContent).toBe("/inbox"));
  });
});

describe("Bildirishnoma tafsiloti — holatlar", () => {
  it("⭐ topilmadi (o'chirilgan, 404) — «Bu bildirishnoma topilmadi», «Ro'yxatga qaytish»; qayta urinilmaydi", async () => {
    const user = userEvent.setup();
    detail = () => Promise.reject(httpError(404));
    open("/inbox/7");
    expect(await screen.findByText("Bu bildirishnoma topilmadi")).toBeInTheDocument();
    expect(screen.getByText("O'chirilgan bo'lishi mumkin.")).toBeInTheDocument();
    expect(detailCalls("7")).toHaveLength(1);
    expect(mocks.patch).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Ro'yxatga qaytish" }));
    await waitFor(() => expect(screen.getByTestId("path").textContent).toBe("/inbox"));
  });

  it("yaroqsiz raqam (400) ham — «topilmadi»", async () => {
    detail = () => Promise.reject(httpError(400));
    open("/inbox/abc");
    expect(await screen.findByText("Bu bildirishnoma topilmadi")).toBeInTheDocument();
  });

  it("server xatosi — xato va «Qayta urinish»", async () => {
    const user = userEvent.setup();
    let fail = true;
    detail = (id) => (fail ? Promise.reject(httpError(500)) : envelope(note(Number(id))));
    open("/inbox/7");
    expect(await screen.findByText("Bildirishnomani yuklab bo'lmadi")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: /Qayta urinish/ }));
    expect(await screen.findByRole("dialog", { name: "Xabar 7" })).toBeInTheDocument();
  });

  it("yuklanmoqda — skelet (status)", async () => {
    detail = () => new Promise(() => undefined);
    open("/inbox/7");
    const dialog = await screen.findByRole("dialog", { name: "Bildirishnoma" });
    expect(within(dialog).getByRole("status", { name: "Bildirishnoma" })).toBeInTheDocument();
  });
});

describe("Bildirishnoma tafsiloti — telefon", () => {
  it("⭐ to'liq ekran, tepada «← Bildirishnomalarga qaytish»; asosiy amal birinchi", async () => {
    const user = userEvent.setup();
    setPhone(true);
    open("/inbox/7");
    const screenDialog = await screen.findByRole("dialog", { name: "Xabar 7" });
    expect(screenDialog).toHaveAttribute("aria-modal", "true");
    expect(screenDialog).toHaveClass("fixed", "inset-0");
    // Pastdagi amallar: asosiy tugma birinchi (barmoq yetadi, fokus tartibi ham shunday).
    const primary = within(screenDialog).getByRole("link", { name: "Buyurtmani ochish" });
    expect(primary.parentElement?.firstElementChild).toBe(primary);
    expect(primary.parentElement).toContainElement(within(screenDialog).getByRole("button", { name: "O'chirish" }));
    await user.click(within(screenDialog).getByRole("button", { name: "Bildirishnomalarga qaytish" }));
    await waitFor(() => expect(screen.getByTestId("path").textContent).toBe("/inbox"));
    expect(screen.queryByRole("dialog", { name: "Xabar 7" })).not.toBeInTheDocument();
  });
});
