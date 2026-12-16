import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import i18n from "../../../i18n";
import tokenStorage from "../../../auth/tokenStorage";
import { api } from "../../../shared/api/api";
import { readStoredLanguage } from "../../../shared/lib/preferencesStorage";
import BrowserTranslateOffer from "./BrowserTranslateOffer";

/**
 * Ega qarori 2026-12-16 («Ha, taklif qilsin»): Chrome sahifani tarjima qilsa — ilovaning o'z tiliga o'tish taklifi,
 * foydalanuvchi o'qiy oladigan tilda.
 */

const reload = vi.fn();
let languages: string[] = ["ru-RU", "ru", "en"];
let patchSpy: MockInstance;

const offer = () => document.querySelector<HTMLElement>("[data-translate-offer]");

/** Chrome tarjimani boshlaydi / to'xtatadi — `<html>` klassi. */
const setTranslated = async (on: boolean) => {
  await act(async () => {
    document.documentElement.classList.toggle("translated-ltr", on);
  });
};

describe("BrowserTranslateOffer — brauzer tarjimasida ilova tiliga o'tish taklifi", () => {
  beforeEach(() => {
    reload.mockReset();
    languages = ["ru-RU", "ru", "en"];
    vi.spyOn(navigator, "languages", "get").mockImplementation(() => languages);
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload } as Location);
    patchSpy = vi.spyOn(api, "patch").mockResolvedValue({ data: {} });
  });

  afterEach(async () => {
    cleanup();
    vi.restoreAllMocks();
    document.documentElement.classList.remove("translated-ltr");
    window.localStorage.clear();
    await i18n.changeLanguage("uz");
  });

  it("tarjima yo'q — banner yo'q; Chrome tarjima qilsa — ruscha taklif, o'zi tarjima qilinmaydi", async () => {
    renderWithProviders(<BrowserTranslateOffer />, { route: "/orders" });
    expect(offer()).toBeNull();

    await setTranslated(true);
    await waitFor(() => expect(offer()).not.toBeNull());

    expect(offer()).toHaveAttribute("translate", "no");
    expect(offer()).toHaveAttribute("lang", "ru");
    expect(offer()).toHaveClass("notranslate");
    expect(offer()).toHaveTextContent("Страница переведена браузером.");
    expect(screen.getByRole("button", { name: "Открыть на русском" })).toBeInTheDocument();

    // «Asl nusxani ko'rsatish» — tarjima o'chdi, taklif ham yo'qoladi.
    await setTranslated(false);
    await waitFor(() => expect(offer()).toBeNull());
  });

  it("«Открыть на русском» — til ruscha, serverdagi sozlamaga yoziladi, sahifa qayta yuklanadi", async () => {
    vi.spyOn(tokenStorage, "getAccessToken").mockReturnValue("token");
    vi.spyOn(api, "get").mockResolvedValue({ data: { data: { settings: {} } } });
    renderWithProviders(<BrowserTranslateOffer />, { route: "/orders" });
    await setTranslated(true);

    fireEvent.click(await screen.findByRole("button", { name: "Открыть на русском" }));

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(i18n.language).toBe("ru");
    expect(document.documentElement.lang).toBe("ru");
    expect(readStoredLanguage()).toBe("ru");
    expect(patchSpy).toHaveBeenCalledWith(
      expect.stringContaining("settings"),
      expect.objectContaining({ settings: expect.objectContaining({ appearance: expect.objectContaining({ language: "ru" }) }) }),
    );
  });

  it("kirmagan (masalan /login) — serverga yozilmaydi, til va qayta yuklash baribir", async () => {
    vi.spyOn(tokenStorage, "getAccessToken").mockReturnValue(null);
    renderWithProviders(<BrowserTranslateOffer />, { route: "/login" });
    await setTranslated(true);

    fireEvent.click(await screen.findByRole("button", { name: "Открыть на русском" }));

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(i18n.language).toBe("ru");
    expect(patchSpy).not.toHaveBeenCalled();
  });

  it("«Не сейчас» — yashiriladi va qayta ochilganda ham chiqmaydi", async () => {
    const first = renderWithProviders(<BrowserTranslateOffer />, { route: "/orders" });
    await setTranslated(true);

    fireEvent.click(await screen.findByRole("button", { name: "Не сейчас" }));
    expect(offer()).toBeNull();
    expect(reload).not.toHaveBeenCalled();
    expect(i18n.language).toBe("uz");

    first.unmount();
    renderWithProviders(<BrowserTranslateOffer />, { route: "/orders" });
    await act(async () => undefined);
    expect(offer()).toBeNull();
  });

  it("brauzer inglizcha — inglizcha taklif", async () => {
    languages = ["en-US", "en"];
    renderWithProviders(<BrowserTranslateOffer />, { route: "/orders" });
    await setTranslated(true);

    expect(await screen.findByRole("button", { name: "Open in English" })).toBeInTheDocument();
    expect(offer()).toHaveAttribute("lang", "en");
  });

  it("ilova allaqachon brauzer tilida yoki brauzer tili ilovada yo'q — taklif yo'q", async () => {
    await i18n.changeLanguage("ru");
    renderWithProviders(<BrowserTranslateOffer />, { route: "/orders" });
    await setTranslated(true);
    await act(async () => undefined);
    expect(offer()).toBeNull();

    cleanup();
    await i18n.changeLanguage("uz");
    languages = ["kk-KZ"];
    renderWithProviders(<BrowserTranslateOffer />, { route: "/orders" });
    await act(async () => undefined);
    expect(offer()).toBeNull();
  });
});
