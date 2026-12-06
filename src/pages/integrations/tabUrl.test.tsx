import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { QueryClient } from "@tanstack/react-query";
import ConnectionPage from "./ConnectionPage";
import ConnectionsPage from "./ConnectionsPage";
import { renderWithProviders } from "../../test/test-utils";

/**
 * OCHIQ TAB URL'DA.
 *
 * ⚠️ NIMA BUZILGAN EDI. Tanlangan ulanish (`?c=`) URL'da edi, tab esa
 * `useState` da. Uch oqibati bor edi:
 *
 *  1. Sahifani yangilash tabni yo'qotardi — operator "Hodisalar" da xatoni
 *     ko'rib turib F5 bossa, "Umumiy holat" ga qaytardi.
 *  2. Havola yuborib bo'lmasdi: "Xavfsizlik tabiga qara" deb aytish uchun
 *     URL yetarli emasdi.
 *  3. Brauzer "orqaga" tugmasi tab almashinuvini bilmasdi.
 */

const apiGetMock = vi.fn();

vi.mock("../../shared/api/api", () => ({
  api: {
    get: (...args: unknown[]) => apiGetMock(...args),
    post: (...args: unknown[]) => apiGetMock(...args),
    patch: (...args: unknown[]) => apiGetMock(...args),
  },
}));

/** Bitta hamkor — chiplar va panel chizilishi uchun yetarli. */
const PARTNER = {
  id: "7",
  name: "BeePost",
  webhook_url: "https://beepost.uz/hook",
  is_active: true,
  createdAt: "2026-01-01T00:00:00Z",
};

/**
 * Tashqi tizim (yetkazuvchi roli, 2-xil) — umumiy ulanish sahifasi («Umumiy holat» paneli bilan). Hamkor endi o'z
 * tablarida (`PartnerView`: Posilkalar · Marketlari · … · Kirish va xavfsizlik), shuning uchun «Umumiy holat»
 * havolalari shu yozuvda tekshiriladi. API manzili va kirish turi yo'q — ro'yxatda «tuzatish» tugmalari chiqadi.
 */
const CARRIER_INTEGRATION = { id: 9, name: "Tez Yetkaz", slug: "tez-yetkaz", type: "api", role: "carrier", category: "cargo", is_active: true };

describe("Ulanish paneli — tab URL'da", () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    apiGetMock.mockImplementation((url: string) => {
      if (String(url).includes("partners")) {
        return Promise.resolve({ data: { data: [PARTNER] } });
      }
      if (String(url) === "integrations") {
        return Promise.resolve({
          data: { data: { items: [CARRIER_INTEGRATION], meta: { total: 1, page: 1, limit: 100, totalPages: 1 } } },
        });
      }
      // Metrika va qolgan so'rovlar — bo'sh javob yetarli.
      return Promise.resolve({ data: { data: [] } });
    });
  });

  /**
   * ⚠️ `window.location` ISHLATILMAYDI. `renderWithProviders`
   * `MemoryRouter` ishlatadi — u brauzer manzilini o'zgartirmaydi, ya'ni
   * `window.location.search` HAR DOIM bo'sh bo'ladi va test jimgina
   * noto'g'ri natija berardi. Marshrut holati router'ning O'ZIDAN o'qiladi.
   */
  const LocationProbe = () => {
    const { pathname, search } = useLocation();
    return (
      <>
        <span data-testid="path">{pathname}</span>
        <span data-testid="search">{search}</span>
      </>
    );
  };

  const open = (route: string) =>
    renderWithProviders(
      <>
        <Routes>
          <Route path="/integrations/connections" element={<ConnectionsPage />} />
          <Route path="/integrations/connections/:connectionId" element={<ConnectionPage />} />
        </Routes>
        <LocationProbe />
      </>,
      { route },
    );

  const currentSearch = () => screen.getByTestId("search").textContent ?? "";
  const currentPath = () => screen.getByTestId("path").textContent ?? "";

  /**
   * ⚠️ `getByRole` ISHLATILMAYDI. antd v6 CSS-in-JS jsdom'da yaroqsiz
   * selektor chiqaradi (`span.mt-0,,, >.ant-switch:only-child`) va
   * `getByRole` ning a11y hisoblashi uslublarni o'qiyotganda `SyntaxError`
   * beradi. Matn bo'yicha topib, eng yaqin tugmani olamiz — natija ayni,
   * lekin uslublar o'qilmaydi.
   */
  const tabButton = (label: RegExp) => {
    /**
     * Matn bir nechta joyda uchraydi (sub-nav yorlig'i, panel ichidagi
     * sarlavha), shu bois TUGMALAR bo'ylab izlanadi — ya'ni faqat
     * bosiladigan element.
     */
    const buttons = Array.from(document.querySelectorAll("button"));
    const match = buttons.find((b) => label.test(b.textContent ?? ""));
    if (!match) throw new Error(`"${label}" uchun tugma topilmadi`);
    return match;
  };

  /**
   * Panel tabi — dizayn v2 `Tabs` (`role="tab"` + `aria-selected`). Ilgari v1 sub-nav tugmasi
   * `aria-current` bilan belgilanardi; holat atributi primitivniki, xulq (URL ↔ tab) o'sha.
   */
  const panelTab = (label: RegExp) => {
    const tabs = Array.from(document.querySelectorAll<HTMLElement>('[role="tab"]'));
    const match = tabs.find((el) => label.test(el.textContent ?? ""));
    if (!match) throw new Error(`"${label}" uchun tab topilmadi`);
    return match;
  };

  it("⭐ URL'dagi tab OCHILADI (havola ishlaydi)", async () => {
    /**
     * Eng muhim tekshiruv: `?t=security` bilan kelgan havola to'g'ridan-
     * to'g'ri Xavfsizlik tabini ochishi kerak. Ilgari har doim "Umumiy
     * holat" ochilardi va havola ma'nosiz edi.
     */
    open("/integrations/connections?c=partner:7&t=security");

    await waitFor(() => expect(panelTab(/Xavfsizlik/i)).toHaveAttribute("aria-selected", "true"));
  });

  it("sukut bo'yicha hamkorda «Posilkalar», tashqi tizimda «Umumiy holat» ochiladi", async () => {
    const { unmount } = open("/integrations/connections?c=partner:7");
    await waitFor(() => expect(panelTab(/^Posilkalar/i)).toHaveAttribute("aria-selected", "true"));
    unmount();

    open("/integrations/connections/integration-9");
    await waitFor(() => expect(panelTab(/Umumiy holat/i)).toHaveAttribute("aria-selected", "true"));
  });

  it("⭐ tab bosilganda URL O'ZGARADI", async () => {
    const user = userEvent.setup();
    open("/integrations/connections?c=partner:7");

    await waitFor(() => expect(panelTab(/Xavfsizlik/i)).toBeTruthy());
    await user.click(panelTab(/Xavfsizlik/i));

    // URL — yagona haqiqat manbai; holat undan o'qiladi.
    await waitFor(() => expect(currentSearch()).toContain("t=security"));
  });

  it("⭐ NOMA'LUM tab birinchi tabga tushadi (havola eskirsa)", async () => {
    /**
     * Eski havolada bo'lmagan yoki bu rol uchun YASHIRILGAN tab bo'lishi
     * mumkin (masalan to'lov tizimida "Hisob-kitob" yo'q). Shunda sahifa
     * bo'sh qolmasligi kerak.
     */
    open("/integrations/connections?c=partner:7&t=allaqanday-yoq-tab");

    await waitFor(() => expect(panelTab(/^Posilkalar/i)).toHaveAttribute("aria-selected", "true"));
  });

  /**
   * ULANISH — O'Z SAHIFASIDA (ega qarori 2026-11-25). Ilgari tafsilot ro'yxat sahifasining pastida, ekrandan
   * tashqarida almashardi: qator bosilsa hech narsa bo'lmagandek ko'rinardi.
   */
  it("⭐ ro'yxatda qator bosilsa ulanishning o'z sahifasi ochiladi, «← Integratsiyalar» ro'yxatga qaytaradi", async () => {
    open("/integrations/connections?scope=partner");

    const link = await waitFor(() => {
      const found = document.querySelector<HTMLAnchorElement>('a[href="/integrations/connections/partner-7"]');
      if (!found) throw new Error("havola yo'q");
      return found;
    });
    // Ro'yxatda tafsilot YO'Q.
    expect(screen.queryByTestId("ovw-checklist")).toBeNull();
    fireEvent.click(link);

    await waitFor(() => expect(currentPath()).toBe("/integrations/connections/partner-7"));
    await waitFor(() => expect(panelTab(/^Posilkalar/i)).toHaveAttribute("aria-selected", "true"));
    expect(document.querySelector("h1")).toHaveTextContent("BeePost");

    // Eski `?scope=partner` («Hamkorlar») — «Biz yetkazamiz»; «←» shu tabga qaytaradi.
    fireEvent.click(document.querySelector('a[href="/integrations/connections?scope=delivery"]')!);
    await waitFor(() => expect(currentPath()).toBe("/integrations/connections"));
    expect(currentSearch()).toBe("?scope=delivery");
  });

  it("⭐ eski havola (`?c=…&t=…`) yangi manzilga yo'naltiriladi, tab saqlanadi", async () => {
    open("/integrations/connections?scope=partner&c=partner:7&t=security");

    await waitFor(() => expect(currentPath()).toBe("/integrations/connections/partner-7"));
    expect(currentSearch()).toBe("?t=security");
    await waitFor(() => expect(panelTab(/Xavfsizlik/i)).toHaveAttribute("aria-selected", "true"));
  });

  it("yo'q ulanish — «Ulanish topilmadi» va ro'yxatga havola", async () => {
    open("/integrations/connections/integration-999");

    await waitFor(() => expect(document.querySelector("h1")).toHaveTextContent("Ulanish topilmadi"));
    expect(screen.getByText("Integratsiyalar ro'yxati").closest("a")).toHaveAttribute(
      "href",
      "/integrations/connections",
    );
  });

  /**
   * UMUMIY HOLAT — RAQAM VA BANNER HAVOLALARI ham URL orqali ishlaydi.
   *
   * ⚠️ Plitkalar `fireEvent` bilan bosiladi: `userEvent` pointer-events
   * uchun uslublarni o'qiydi va `@container` sinfi ostida jsdom selektor
   * xatosiga uriladi (yuqoridagi `getByRole` izohiga qarang).
   */
  const overviewTile = (label: string) =>
    document.querySelector<HTMLButtonElement>(`button[aria-label^="${label}:"]`);

  it("⭐ Umumiy holatdagi RAQAM bosilganda tegishli tab ochiladi va URL o'zgaradi", async () => {
    open("/integrations/connections/integration-9");

    await waitFor(() => expect(overviewTile("Jami")).toBeTruthy());
    fireEvent.click(overviewTile("Jami")!);

    await waitFor(() => expect(currentSearch()).toContain("t=shipments"));
    await waitFor(() => expect(panelTab(/Posilkalar/i)).toHaveAttribute("aria-selected", "true"));
  });

  it("⭐ mavjud fixTab havolalari ishlaydi: yetishmagan qatorlarning tugmalari Sozlamalarga olib boradi", async () => {
    open("/integrations/connections/integration-9");

    // Majburiy yetishmagan qator (API manzili) — aniq fe'lli tugma Sozlamalarga olib boradi.
    const checklist = await screen.findByTestId("ovw-checklist");
    fireEvent.click(within(checklist).getByText("API manzilini kiritish").closest("button")!);
    await waitFor(() => expect(currentSearch()).toContain("t=settings"));

    // Ikkinchi yetishmagan qator (kirish turi) ham — o'z tugmasi bilan.
    fireEvent.click(panelTab(/Umumiy holat/i));
    await waitFor(() => expect(currentSearch()).toContain("t=overview"));
    const again = await screen.findByTestId("ovw-checklist");
    fireEvent.click(within(again).getByText("Kirish turini tanlash").closest("button")!);
    await waitFor(() => expect(currentSearch()).toContain("t=settings"));
  });

  it("⭐ \"Yangilash\" TanStack Query keshini invalidatsiya qiladi, sahifa qayta yuklanmaydi", async () => {
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    open("/integrations/connections/integration-9");

    const actions = await screen.findByTestId("ovw-actions");
    const searchBefore = currentSearch();
    const metricsCallsBefore = apiGetMock.mock.calls.filter(([url]) => String(url).includes("metrics")).length;

    const refresh = within(actions).getByText("Yangilash").closest("button")!;
    // Metrika birinchi marta yuklanayotganda tugma band (`loading`) — bosish kutadi.
    await waitFor(() => expect(refresh).not.toHaveAttribute("aria-busy", "true"));
    fireEvent.click(refresh);

    await waitFor(() => {
      const keys = invalidate.mock.calls.map(([filters]) => JSON.stringify(filters?.queryKey));
      expect(keys).toEqual(
        expect.arrayContaining([
          JSON.stringify(["integration-metrics"]),
          JSON.stringify(["admin-partners"]),
          JSON.stringify(["integrations"]),
          JSON.stringify(["integration-settlement", "balance"]),
        ]),
      );
    });
    // Invalidatsiya ochiq so'rovni fonda qayta yuboradi — sahifa esa o'sha joyida.
    await waitFor(() =>
      expect(apiGetMock.mock.calls.filter(([url]) => String(url).includes("metrics")).length).toBeGreaterThan(
        metricsCallsBefore,
      ),
    );
    expect(currentSearch()).toBe(searchBefore);
    expect(screen.getByTestId("ovw-actions")).toBeInTheDocument();
    invalidate.mockRestore();
  });

  it("⭐ Hisob-kitob: «Qarz yozuvlari» dagi «To'lov №82» URL'ni o'zgartirmaydi — «Olingan to'lovlar» ga fokus (IS-3)", async () => {
    const TEZ = { id: 9, name: "Tez Yetkaz", slug: "tez-yetkaz", type: "api", role: "carrier", category: "cargo", is_active: true };
    apiGetMock.mockImplementation((url: string) => {
      const path = String(url);
      if (path === "integrations") {
        return Promise.resolve({ data: { data: { items: [TEZ], meta: { total: 1, page: 1, limit: 100, totalPages: 1 } } } });
      }
      if (path === "integrations/receivables") {
        return Promise.resolve({
          data: {
            data: {
              items: [{ id: 4, order_id: "10209", integration_id: "9", external_ref: "TY-447738", amount: "1150000.00", status: "settled", remittance_id: "82", settled_at: "2026-10-14T06:20:00.000Z" }],
              pagination: { total: 1, page: 1, limit: 20 },
            },
          },
        });
      }
      if (path === "integrations/9/remittances") {
        return Promise.resolve({
          data: {
            data: {
              items: [{ id: 82, created_at: "2026-10-14T06:20:00.000Z", amount: 1500000, settled_count: 1, status: "active", cashbox_posted: true }],
              pagination: { total: 1, page: 1, limit: 10 },
            },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });
    open("/integrations/connections?scope=external&c=integration:9&t=settlement");

    const link = await waitFor(() => tabButton(/^To'lov №82$/));
    const searchBefore = currentSearch();
    fireEvent.click(link);
    expect(document.querySelector("[data-remittances-head]")).toHaveFocus();
    expect(currentSearch()).toBe(searchBefore);
    expect(searchBefore).toContain("t=settlement");
  });
});

