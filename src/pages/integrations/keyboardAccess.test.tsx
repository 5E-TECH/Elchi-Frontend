import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useParams } from "react-router-dom";
import { renderWithProviders } from "../../test/test-utils";
import CatalogPage from "./CatalogPage";

/**
 * KLAVIATURA BILAN KIRISH.
 *
 * ⚠️ NIMA BUZILGAN EDI. Katalog kartalari antd `Card` + `onClick` edi, ya'ni
 * oddiy `div`. U fokus OLMAYDI, Enter/Bo'shliq ishlamaydi va skrin-riderga
 * "bu bosiladigan narsa" deb aytilmaydi.
 *
 * Katalog — ustaga kirishning YAGONA yo'li. Ya'ni sichqonchasiz foydalanuvchi
 * uchun butun "yangi ulanish" oqimi BERK edi.
 *
 * Karta — haqiqiy `<button>` (`Pressable`, dizayn v2 5-bosqich: `role="button"`
 * taqiqlangan). Ichida faqat `<span>` — tugma ichida to'g'ri; fokus, Enter va
 * Bo'shliq brauzerning o'zida.
 */

/**
 * Usta o'rniga sodda stub — navigatsiya HAQIQATAN bo'lganini va QAYSI tur
 * bilan ketganini tekshirish uchun. Busiz "Enter ishladi" degan test hech
 * narsani isbotlamasdi: `MemoryRouter` ichida yo'l o'zgarishi ko'rinmaydi.
 */
const WizardStub = () => {
  const { typeKey } = useParams();
  return <div data-testid="wizard">usta: {typeKey}</div>;
};

/*
  ⚠️ `renderWithProviders`: i18n (matnlar kalitlar orqali — busiz `t()` kalitning o'zini qaytaradi va aria-label
  o'qilmas bo'lib qoladi), router, Redux (rol — Carrier API kartasi faqat superadmin / admin) va React Query (HQ
  filiali). Rolsiz do'konda Carrier API kartasi chizilmaydi — bu yerda faqat usta kartalari tekshiriladi.
*/
const renderCatalog = () =>
  renderWithProviders(
    <Routes>
      <Route path="/integrations/new" element={<CatalogPage />} />
      <Route path="/integrations/new/:typeKey" element={<WizardStub />} />
    </Routes>,
    { route: "/integrations/new" },
  );

describe("Katalog kartalari — klaviatura", () => {
  it("kartalar TUGMA sifatida e'lon qilingan", () => {
    renderCatalog();
    const cards = screen.getAllByRole("button", { name: /ulanish yaratish/i });
    // Registrda bir nechta tur bor — test bo'shliqda ishlamasin. Ega 2026-12-03: «Ko'zgu», «To'lov tizimi» va
    // «Marketplace (biz ulanamiz)» katalogdan yashirildi — 3 ta tur qoldi (hamkor, CRM, yetkazuvchi).
    expect(cards.length).toBeGreaterThanOrEqual(3);
  });

  it("⭐ har bir karta FOKUS olishi mumkin", () => {
    renderCatalog();
    for (const card of screen.getAllByRole("button", {
      name: /ulanish yaratish/i,
    })) {
      // Haqiqiy `<button>` — Tab tartibida o'zi bor (`tabIndex` shart emas).
      expect(card.tagName).toBe("BUTTON");
      expect(card).not.toHaveAttribute("tabindex", "-1");
      card.focus();
      expect(card).toHaveFocus();
    }
  });

  it("⭐ ENTER bosilganda usta OCHILADI", async () => {
    const user = userEvent.setup();
    renderCatalog();

    const card = screen.getAllByRole("button", {
      name: /ulanish yaratish/i,
    })[0];
    card.focus();
    expect(card).toHaveFocus();

    await user.keyboard("{Enter}");

    // Haqiqiy tekshiruv: marshrut o'zgardi va TUR ham uzatildi.
    expect(screen.getByTestId("wizard")).toBeTruthy();
    expect(screen.getByTestId("wizard").textContent).toMatch(/usta: \w+/);
  });

  it("⭐ BO'SHLIQ ham ochadi (tugma standarti)", async () => {
    /**
     * Enter va Bo'shliq — ikkisi ham tugma standarti. Faqat Enterni
     * qo'llab-quvvatlash klaviatura foydalanuvchisi uchun kutilmagan
     * xatti-harakat bo'lardi.
     */
    const user = userEvent.setup();
    renderCatalog();

    const card = screen.getAllByRole("button", {
      name: /ulanish yaratish/i,
    })[0];
    card.focus();
    await user.keyboard(" ");

    expect(screen.getByTestId("wizard")).toBeTruthy();
  });

  it("⭐ BOSHQA tugma HECH NARSA qilmaydi", async () => {
    /**
     * Har qanday tugmaga ochilsa, kartalar orasida Tab bilan yurish
     * mumkin bo'lmasdi: o'q tugmalari yoki harf bosilishi bilan sahifa
     * almashib ketardi.
     */
    const user = userEvent.setup();
    renderCatalog();

    const card = screen.getAllByRole("button", {
      name: /ulanish yaratish/i,
    })[0];
    card.focus();
    await user.keyboard("{ArrowDown}a");

    expect(screen.queryByTestId("wizard")).toBeNull();
  });

  it("⭐ har bir kartada o'qiladigan NOM bor", () => {
    /**
     * Skrin-rider uchun: `role="button"` yolg'iz "tugma" deb o'qiladi va
     * qaysi ulanish ekani ma'lum bo'lmaydi.
     */
    renderCatalog();
    for (const card of screen.getAllByRole("button", {
      name: /ulanish yaratish/i,
    })) {
      const label = card.getAttribute("aria-label") ?? "";
      expect(label.length).toBeGreaterThan("— ulanish yaratish".length);
    }
  });
});
