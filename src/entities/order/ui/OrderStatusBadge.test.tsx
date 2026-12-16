import { cleanup, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import i18n, { i18nReady } from "../../../i18n";
import en from "../../../locales/en/status.json";
import ru from "../../../locales/ru/status.json";
import uz from "../../../locales/uz/status.json";
import { TONE_SOFT } from "../../../shared/ui/primitives/tone";
import { ORDER_STATUSES, ORDER_STATUS_REGISTRY } from "../model/statusRegistry";
import { OrderReturnPlace, OrderStatusBadge } from "./OrderStatusBadge";

/**
 * BUYURTMA HOLATI BELGISI — registrdagi ton/yorliq, maketdagidek nuqtali
 * (ikonkasiz), «Bekor — jo'natilgan» chegarali; noma'lum holat yiqitmaydi.
 */

const classesOf = (value: string) => value.split(/\s+/).filter(Boolean);
const LOCALES = { uz, ru, en } as const;

const renderBadge = (status: unknown) =>
  render(
    <I18nextProvider i18n={i18n}>
      <OrderStatusBadge status={status} data-testid="badge" />
    </I18nextProvider>,
  );

beforeAll(async () => {
  await i18nReady;
  await i18n.changeLanguage("uz");
});

afterAll(async () => {
  await i18n.changeLanguage("uz");
});

describe("OrderStatusBadge — 11 holat (uz)", () => {
  it.each(ORDER_STATUSES.filter((status) => status !== "returned_to_market"))("%s", (status) => {
    const meta = ORDER_STATUS_REGISTRY[status];
    renderBadge(status);
    const el = screen.getByTestId("badge");
    const [, key] = meta.labelKey.split(".");
    expect(el).toHaveTextContent((uz.order as Record<string, string>)[key]);
    expect(el).toHaveAttribute("data-order-status", meta.key);
    // Maket: el-badge el-badge-dot — nuqta bor, ikonka yo'q.
    expect(el.querySelector("[data-badge-dot]")).not.toBeNull();
    expect(el.querySelector("svg")).toBeNull();
    if (meta.variant === "outline") {
      expect(el).toHaveClass("text-danger-fg", "bg-transparent", "ring-current");
    } else {
      expect(el).toHaveClass(...classesOf(TONE_SOFT[meta.tone]));
    }
  });

  it("«Bekor — jo'natilgan» — danger + chegarali", () => {
    renderBadge("cancelled (sent)");
    const el = screen.getByTestId("badge");
    expect(el).toHaveTextContent("Bekor — jo'natilgan");
    expect(el).toHaveClass("text-danger-fg", "bg-transparent", "ring-1", "ring-inset", "ring-current");
  });

  it("«Yopilgan» — neytral (rangsiz)", () => {
    renderBadge("closed");
    expect(screen.getByTestId("badge")).toHaveClass("bg-sunken", "text-text-muted", "ring-border");
  });
});

describe("OrderStatusBadge — API yozilishlari", () => {
  it.each([
    ["ON_THE_ROAD", "Yo'lda"],
    ["on_the_road", "Yo'lda"],
    ["cancelled_sent", "Bekor — jo'natilgan"],
    ["canceled", "Bekor qilingan"],
    ["partly paid", "Qisman to'langan"],
    // SllBYhnt: alohida yorliq — «Yangi» ham, boshqa holat ham emas.
    ["waiting_customer", "Mijoz kutilmoqda"],
    ["returned_to_market", "Marketga topshirildi"],
    ["RETURNED_TO_MARKET", "Marketga topshirildi"],
  ])("%s → «%s»", (raw, label) => {
    renderBadge(raw);
    expect(screen.getByTestId("badge")).toHaveTextContent(label);
  });
});

describe("OrderStatusBadge — noma'lum holat", () => {
  it("noma'lum qiymat — neytral, o'qiladigan xom qiymat bilan", () => {
    renderBadge("lost_in_transit");
    const el = screen.getByTestId("badge");
    expect(el).toHaveTextContent("Lost in transit");
    expect(el).toHaveAttribute("data-order-status", "unknown");
    expect(el).toHaveClass("bg-sunken", "text-text-muted");
    expect(el.querySelector("[data-badge-dot]")).not.toBeNull();
  });

  it.each([null, undefined, "", "   ", {}, []])("%j — «Noma'lum», hech qachon bo'sh emas", (raw) => {
    renderBadge(raw);
    const el = screen.getByTestId("badge");
    expect(el).toHaveTextContent("Noma'lum");
    expect(el).toHaveClass("bg-sunken", "text-text-muted");
  });
});

describe("OrderStatusBadge — ru/en", () => {
  it.each(["ru", "en"] as const)("%s: har holat o'z tilidagi yorliq bilan", async (lang) => {
    await i18n.changeLanguage(lang);
    try {
      for (const status of ORDER_STATUSES) {
        const { unmount } = renderBadge(status);
        const [, key] = ORDER_STATUS_REGISTRY[status].labelKey.split(".");
        expect(screen.getByTestId("badge")).toHaveTextContent(
          (LOCALES[lang].order as Record<string, string>)[key],
        );
        unmount();
      }
      const { unmount } = renderBadge(null);
      expect(screen.getByTestId("badge")).toHaveTextContent(LOCALES[lang].order.unknown);
      unmount();
    } finally {
      await i18n.changeLanguage("uz");
    }
  });
});

const renderStage = (status: unknown, order: Record<string, unknown>, withPlace = false) =>
  render(
    <I18nextProvider i18n={i18n}>
      <OrderStatusBadge status={status} order={order} withPlace={withPlace} data-testid="badge" />
    </I18nextProvider>,
  );

describe("OrderStatusBadge — bekor bosqichi (tizim-states-data §09)", () => {
  it("«Marketga topshirildi» — `order` siz ham: neytral, PackageCheck ikonkasi, nuqtasiz (ega qarori 2026-10-19)", () => {
    renderBadge("returned_to_market");
    const el = screen.getByTestId("badge");
    expect(el).toHaveTextContent("Marketga topshirildi");
    expect(el).toHaveAttribute("data-order-status", "returned_to_market");
    expect(el).toHaveAttribute("data-cancel-stage", "market");
    expect(el).toHaveClass("bg-sunken", "text-text-muted");
    expect(el.querySelector("svg")).not.toBeNull();
    expect(el.querySelector("[data-badge-dot]")).toBeNull();
  });

  it.each([
    ["courier", "cancelled", { holder_type: "COURIER" }, "Bekor · kuryerda"],
    ["in_transit", "cancelled (sent)", {}, "Bekor · yo'lda"],
    ["branch", "cancelled", { holder_type: "BRANCH", post_id: "41" }, "Bekor · filialda"],
    ["hq", "cancelled", { holder_type: "HQ", post_id: "41" }, "Bekor · Bosh ofisda"],
  ] as const)("%s — danger, ikonka bilan: «%s»", (stage, status, order, label) => {
    renderStage(status, order);
    const el = screen.getByTestId("badge");
    expect(el).toHaveTextContent(label);
    expect(el).toHaveAttribute("data-cancel-stage", stage);
    expect(el).toHaveClass("text-danger-fg");
    expect(el.querySelector("svg")).not.toBeNull();
    expect(el.querySelector("[data-badge-dot]")).toBeNull();
    if (stage === "in_transit") expect(el).toHaveClass("ring-current", "bg-transparent");
  });

  it("bosqich aniqlanmasa — oddiy «Bekor qilingan» (nuqtali)", () => {
    renderStage("cancelled", {});
    const el = screen.getByTestId("badge");
    expect(el).toHaveTextContent("Bekor qilingan");
    expect(el).not.toHaveAttribute("data-cancel-stage");
    expect(el.querySelector("[data-badge-dot]")).not.toBeNull();
  });

  it("bekor bo'lmagan buyurtma — `order` bilan ham oddiy belgi (bekor bosqichisiz)", () => {
    renderStage("on_the_road", { holder_type: "BRANCH" });
    expect(screen.getByTestId("badge")).toHaveTextContent("Yo'lda");
    expect(screen.getByTestId("badge")).not.toHaveAttribute("data-cancel-stage");
  });
});

// COURIER-SCAN (ega, 2026-11-17, savol 4 sukuti): kuryerdagi tayyor buyurtma — «Kuryerda», ton `waiting` niki.
describe("OrderStatusBadge — «Kuryerda» (waiting + kuryer)", () => {
  it.each([
    ["holder_type COURIER", { holder_type: "COURIER" }],
    ["courier_id", { courier_id: "44" }],
    ["holder_courier_id", { holder_courier_id: "44" }],
  ] as const)("%s → «Kuryerda», ton va nuqta «Kutilmoqda» niki", (_label, order) => {
    renderStage("waiting", order);
    const el = screen.getByTestId("badge");
    // Ega 2026-12-16 (UX tahlili): holat nomi bir xil — «Kutilmoqda · kuryerda» (bekor bosqichlari kabi).
    expect(el).toHaveTextContent("Kutilmoqda · kuryerda");
    expect(el).toHaveAttribute("data-order-status", "waiting");
    expect(el).toHaveAttribute("data-holder", "courier");
    expect(el).toHaveClass("text-warning-fg");
    expect(el.querySelector("[data-badge-dot]")).not.toBeNull();
    expect(el).not.toHaveAttribute("data-cancel-stage");
  });

  it("kuryersiz kutilmoqda («0» sentineli ham) va `order` siz — «Kutilmoqda»", () => {
    renderStage("waiting", { holder_type: "BRANCH", courier_id: "0" });
    expect(screen.getByTestId("badge")).toHaveTextContent("Kutilmoqda");
    expect(screen.getByTestId("badge")).not.toHaveAttribute("data-holder");
  });

  it("boshqa holat kuryerda bo'lsa ham o'z yorlig'i (masalan «Yo'lda»)", () => {
    renderStage("on the road", { holder_type: "COURIER", courier_id: "44" });
    expect(screen.getByTestId("badge")).toHaveTextContent("Yo'lda");
  });

  it.each([
    ["ru", "Ожидается · у курьера"],
    ["en", "Waiting · with courier"],
  ])("%s: «%s»", async (language, label) => {
    await i18n.changeLanguage(language);
    try {
      renderStage("waiting", { courier_id: "44" });
      expect(screen.getByTestId("badge")).toHaveTextContent(label);
    } finally {
      await i18n.changeLanguage("uz");
    }
  });
});

describe("OrderStatusBadge — bekor bosqichining joy qatori", () => {
  it("joy qatori: «Toshkent HQ · 2 kun»", () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000 - 3_600_000).toISOString();
    renderStage("cancelled", { holder_type: "HQ", post_id: "41", branch: { id: "1", name: "Toshkent HQ" }, last_handover_at: twoDaysAgo }, true);
    expect(screen.getByTestId("badge")).toHaveTextContent("Bekor · Bosh ofisda");
    expect(screen.getByTestId("cancel-return-place")).toHaveTextContent("Toshkent HQ · 2 kun");
  });

  it("joy qatori: yo'ldagisi «→ Toshkent HQ»", () => {
    renderStage("cancelled", { transport_status: "cancelled (sent)", branch: { name: "Toshkent HQ" } }, true);
    expect(screen.getByTestId("badge")).toHaveTextContent("Bekor · yo'lda");
    expect(screen.getByTestId("cancel-return-place")).toHaveTextContent("→ Toshkent HQ");
  });

  it("ma'lumot yo'q bo'lsa joy qatori chizilmaydi", () => {
    renderStage("cancelled", { holder_type: "HQ", post_id: "41" }, true);
    expect(screen.queryByTestId("cancel-return-place")).toBeNull();
  });

  it.each([
    ["ru", "Отменён · в головном офисе", "Toshkent HQ · 3 дня"],
    ["en", "Cancelled · at HQ", "Toshkent HQ · 3 days"],
  ] as const)("%s: bosqich va kun ko'plik shakli", async (lang, label, place) => {
    await i18n.changeLanguage(lang);
    try {
      const at = new Date(Date.now() - 3 * 86_400_000 - 60_000).toISOString();
      renderStage("cancelled", { holder_type: "HQ", post_id: "41", branch: { name: "Toshkent HQ" }, last_handover_at: at }, true);
      expect(screen.getByTestId("badge")).toHaveTextContent(label);
      expect(screen.getByTestId("cancel-return-place")).toHaveTextContent(place);
    } finally {
      await i18n.changeLanguage("uz");
    }
  });

  it("OrderReturnPlace — alohida (telefon kartasi qatori)", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <OrderReturnPlace order={{ status: "cancelled", holder_type: "COURIER", courier: { name: "Jasur Tursunov" } }} />
      </I18nextProvider>,
    );
    expect(screen.getByTestId("cancel-return-place")).toHaveTextContent("Jasur Tursunov");
  });
});

describe("vOczoOUE 2-bosqich — joy qatori backend `cancel_return` dan, «N kun» ranglari, BG7 belgilari", () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000 - 3_600_000).toISOString();
  const hqOrder = (days: number, extra: Record<string, unknown> = {}) => ({
    status: "cancelled",
    return_stage: "hq",
    cancel_return: { stage: "hq", place_type: "HQ", place_name: "Toshkent HQ", received_at: daysAgo(days) },
    ...extra,
  });
  const renderPlace = (order: unknown, withHandoverFlags = false) =>
    render(
      <I18nextProvider i18n={i18n}>
        <OrderReturnPlace order={order} withHandoverFlags={withHandoverFlags} />
      </I18nextProvider>,
    );

  it.each([
    [2, undefined, "Toshkent HQ · 2 kun"],
    [3, "warn", "Toshkent HQ · 3 kun"],
    [8, "alert", "Toshkent HQ · 8 kun"],
  ] as const)("%s kun → daraja %s", (days, level, text) => {
    renderPlace(hqOrder(days));
    expect(screen.getByTestId("cancel-return-place")).toHaveTextContent(text);
    const age = screen.getByTestId("cancel-return-age");
    expect(age.dataset.level).toBe(level);
    if (level) expect(classesOf(age.className)).toEqual(expect.arrayContaining(["font-semibold", "text-warning-fg"]));
    else expect(age.className).not.toContain("text-warning-fg");
    // ≥ 7 — rang yolg'iz emas: ogohlantirish ikonkasi ham.
    expect(age.querySelector("svg") !== null).toBe(level === "alert");
  });

  it("«Marketga topshirildi» — ro'yxatda vaqt va usul («… · Parol orqali»)", () => {
    renderPlace({
      status: "returned_to_market",
      cancel_return: {
        stage: "market",
        place_name: "Samarqand filiali",
        handed_over_at: "2026-10-03T10:20:00+05:00",
        handover_method: "pin",
      },
    });
    const place = screen.getByTestId("cancel-return-place");
    expect(place).toHaveTextContent(/^Samarqand filiali · 03\.10\.2026, \d\d:\d\d · Parol orqali$/);
  });

  it("xodim ro'yxatida: «Eskalatsiya» (qizil) va «Marketga eslatildi (sana)»", () => {
    renderPlace(
      hqOrder(8, { handover_notified_at: "2026-10-21T10:05:00+05:00", handover_escalated_at: "2026-10-25T10:05:00+05:00" }),
      true,
    );
    const badge = screen.getByTestId("cancel-return-escalated");
    expect(badge).toHaveTextContent("Eskalatsiya");
    expect(classesOf(badge.className)).toEqual(expect.arrayContaining(classesOf(TONE_SOFT.danger)));
    expect(screen.getByTestId("cancel-return-notified")).toHaveTextContent("Marketga eslatildi (21.10.2026)");
  });

  it("market tomonida (`withHandoverFlags` yo'q) va filial/HQ'dan boshqa bosqichda — BG7 belgilari yo'q", () => {
    const flags = { handover_notified_at: "2026-10-21T10:05:00+05:00", handover_escalated_at: "2026-10-25T10:05:00+05:00" };
    renderPlace(hqOrder(8, flags));
    expect(screen.queryByTestId("cancel-return-escalated")).toBeNull();
    expect(screen.queryByTestId("cancel-return-notified")).toBeNull();
    cleanup();
    renderPlace({ status: "returned_to_market", cancel_return: { stage: "market", place_name: "Toshkent HQ" }, ...flags }, true);
    expect(screen.queryByTestId("cancel-return-escalated")).toBeNull();
  });
});

