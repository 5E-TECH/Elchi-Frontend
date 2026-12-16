import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/test-utils";
import OrderMeta from "./OrderMeta";
import OrderParentBanner from "./OrderParentBanner";

/**
 * BUYURTMA MA'LUMOTLARI widgeti.
 *
 * ⚠️ `getByRole` ISHLATILMAYDI (antd CSS-in-JS jsdom'da selektor xatosi) —
 * elementlar `data-testid`, matn va atributlar bo'yicha topiladi.
 */

const apiGet = vi.hoisted(() => vi.fn());
vi.mock("../../../shared/api/api", () => ({ api: { get: apiGet } }));

const ORDER_95 = {
  id: "95",
  where_deliver: "center",
  market: { id: "m7", name: "Kimdur Kimdur", phone_number: "+998992222222" },
  market_tariff: 70000,
  courier_tariff: 25000,
  courier_share: 25000,
  branch_share: 0,
  courier_id: "93",
  post_id: "78",
  holder_type: "COURIER",
  holder_courier_id: "93",
  sold_at: "1784557174975",
  branch: { id: "1", name: "HQ Toshkent" },
};

/** 0Rn5U6AD: backend xodimlarga filial va kuryer kontaktini ham beradi. */
const ORDER_CONTACTS = {
  ...ORDER_95,
  branch: {
    id: "1",
    name: "HQ Toshkent",
    phone_number: "+998712000001",
    manager: { id: "5", name: "Menejer Karim", phone_number: "+998901112233" },
  },
  courier: { id: "93", name: "Xorazm Courier", phone_number: "+998970000090" },
};

const row = (id: string) => screen.getByTestId(id);
const tariffValue = (field: string) =>
  document.querySelector<HTMLElement>(`[data-tariff="${field}"] dd`)!;

describe("OrderMeta", () => {
  beforeEach(() => {
    apiGet.mockReset();
    apiGet.mockImplementation((url: string) => {
      if (url === "users/93") {
        return Promise.resolve({ data: { statusCode: 200, data: { id: "93", name: "Xorazm Courier", phone_number: "+998970000090" } } });
      }
      if (url === "branches/12") return Promise.resolve({ data: { statusCode: 200, data: { id: "12", name: "Urganch filiali" } } });
      return Promise.reject(new Error(`unexpected ${url}`));
    });
  });

  it("⭐ admin: ID (nusxalash), market + tel, filial, pochta havolasi, kuryer + tel, hozir kimda, yetkazish turi", async () => {
    renderWithProviders(<OrderMeta order={ORDER_95} role="admin" canOpenMails />);

    expect(row("meta-id")).toHaveTextContent("#95");
    expect(row("meta-id").querySelector('button[aria-label="Buyurtma raqamini nusxalash"]')).toBeTruthy();
    expect(row("meta-market")).toHaveTextContent("Kimdur Kimdur");
    expect(row("meta-market").querySelector("a")!.getAttribute("href")).toBe("tel:+998992222222");
    // D-14: telefon mijoz kartasidagidek formatlangan.
    expect(row("meta-market").querySelector("a")).toHaveTextContent("+998 99 222 22 22");
    expect(row("meta-branch")).toHaveTextContent("HQ Toshkent");
    expect(row("meta-post").querySelector("a")!.getAttribute("href")).toBe("/mails/78");
    expect(row("meta-delivery")).toHaveTextContent("Markazgacha");
    expect(row("meta-sold-at").textContent).toMatch(/2026/);

    // Kuryer nomi va telefoni `GET users/93` dan — bosiladigan tel: havola.
    await waitFor(() => expect(row("meta-courier")).toHaveTextContent("Xorazm Courier"));
    expect(row("meta-courier").querySelector("a")!.getAttribute("href")).toBe("tel:+998970000090");
    expect(row("meta-courier").querySelector("a")).toHaveTextContent("+998 97 000 00 90");
    expect(row("meta-holder")).toHaveTextContent("Kuryerda: Xorazm Courier");
    expect(apiGet).toHaveBeenCalledTimes(1);
  });

  it("rwAy8Qyk: `order_number` bor — «#EL-100095» (sarlavha bilan bir xil raqam), nusxa «EL-100095»", async () => {
    const user = userEvent.setup();
    renderWithProviders(<OrderMeta order={{ ...ORDER_95, order_number: "EL-100095" }} role="admin" canOpenMails />);

    expect(row("meta-id")).toHaveTextContent("#EL-100095");
    await user.click(screen.getByRole("button", { name: "Buyurtma raqamini nusxalash" }));
    await expect(navigator.clipboard.readText()).resolves.toBe("EL-100095");
  });

  it("⭐ tarif sukut bo'yicha YOPIQ (qatorlar yo'q), ko'z tugmasi ochadi va yopadi (admin — hammasi)", () => {
    renderWithProviders(<OrderMeta order={ORDER_95} role="admin" />);
    const block = screen.getByTestId("meta-tariffs");
    // Ega 2026-12-16: yopiq tariflar joy egallamaydi (avval 4 ta xira qator edi).
    expect(block.querySelectorAll("[data-tariff]")).toHaveLength(0);
    const toggle = block.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-label", "Tarifni ko'rsatish");

    fireEvent.click(toggle);
    expect(block.querySelectorAll("[data-tariff]")).toHaveLength(4);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(block.querySelector(`#${CSS.escape(toggle.getAttribute("aria-controls")!)}`)).toBeTruthy();
    expect(tariffValue("marketTariff").textContent).toMatch(/70\s000 so'm/);
    expect(tariffValue("courierTariff").textContent).toMatch(/25\s000 so'm/);
    // Haqiqiy 0 — "0 so'm", yo'q qiymat emas.
    expect(tariffValue("branchShare").textContent).toMatch(/^0 so'm$/);
    expect(toggle).toHaveAttribute("aria-label", "Tarifni yashirish");

    fireEvent.click(toggle);
    expect(block.querySelectorAll("[data-tariff]")).toHaveLength(0);
  });

  it("⭐ superadmin — 70 000 / 25 000 (market va kuryer tarifi) ko'rinadi", () => {
    renderWithProviders(<OrderMeta order={ORDER_95} role="superadmin" />);
    fireEvent.click(screen.getByTestId("meta-tariffs").querySelector("button[aria-expanded]")!);
    expect(tariffValue("marketTariff").textContent).toMatch(/^70\s000 so'm$/);
    expect(tariffValue("courierTariff").textContent).toMatch(/^25\s000 so'm$/);
  });

  it("⭐ sotilgan vaqt Toshkent zonasida va timeline bilan AYNI formatda", () => {
    renderWithProviders(<OrderMeta order={{ ...ORDER_95, sold_at: "2026-07-19T20:30:00.000Z" }} role="admin" />);
    expect(row("meta-sold-at")).toHaveTextContent("20.07.2026, 01:30:00");
  });

  it("⭐ har qatorda yorliq va qiymat BIR qatorda (yorliq qisqarmaydi, qiymat kesiladi, title'da to'liq)", () => {
    renderWithProviders(<OrderMeta order={ORDER_95} role="market" />);
    for (const id of ["meta-id", "meta-market", "meta-branch", "meta-post", "meta-courier", "meta-holder"]) {
      const label = row(id).querySelector("[data-meta-label]")!;
      const value = row(id).querySelector("[data-meta-value]")!;
      expect(label.className, id).toContain("whitespace-nowrap");
      expect(label.className, id).toContain("shrink-0");
      expect(value.className, id).toContain("whitespace-nowrap");
      expect(label.parentElement, id).toBe(value.parentElement);
    }
    expect(row("meta-market").querySelector("[data-meta-value]")!.getAttribute("title")).toBe(
      "Kimdur Kimdur · +998 99 222 22 22",
    );
  });

  it("market — faqat market tarifi; kuryer kontakti so'ralmaydi (403 bo'lardi), #id ko'rinadi", () => {
    renderWithProviders(<OrderMeta order={ORDER_95} role="market" />);
    const block = screen.getByTestId("meta-tariffs");
    fireEvent.click(block.querySelector("button[aria-expanded]")!);
    expect(Array.from(block.querySelectorAll("[data-tariff]")).map((el) => el.getAttribute("data-tariff"))).toEqual([
      "marketTariff",
    ]);
    expect(row("meta-courier")).toHaveTextContent("#93");
    expect(apiGet).not.toHaveBeenCalled();
    // Pochtaga ruxsat yo'q — raqam havola emas.
    expect(row("meta-post").querySelector("a")).toBeNull();
    expect(row("meta-post")).toHaveTextContent("#78");
  });

  it("kuryer — faqat kuryer tarifi; o'z buyurtmasida O'Z kontakti (so'rovsiz)", () => {
    renderWithProviders(
      <OrderMeta order={ORDER_95} role="courier" self={{ id: "93", name: "Men Kuryer", phone_number: "+998901112233" }} />,
    );
    fireEvent.click(screen.getByTestId("meta-tariffs").querySelector("button[aria-expanded]")!);
    expect(
      Array.from(screen.getByTestId("meta-tariffs").querySelectorAll("[data-tariff]")).map((el) =>
        el.getAttribute("data-tariff"),
      ),
    ).toEqual(["courierTariff"]);
    expect(row("meta-courier")).toHaveTextContent("Men Kuryer");
    expect(row("meta-courier").querySelector("a")!.getAttribute("href")).toBe("tel:+998901112233");
    expect(apiGet).not.toHaveBeenCalled();
  });

  it("registrator — tarif bloki UMUMAN yo'q", () => {
    renderWithProviders(<OrderMeta order={ORDER_95} role="registrator" />);
    expect(screen.queryByTestId("meta-tariffs")).not.toBeInTheDocument();
  });

  it("o'lchanmagan tarif \"—\", 0 emas", () => {
    renderWithProviders(<OrderMeta order={{ ...ORDER_95, market_tariff: null }} role="admin" />);
    fireEvent.click(screen.getByTestId("meta-tariffs").querySelector("button[aria-expanded]")!);
    expect(tariffValue("marketTariff").textContent).toBe("—");
  });

  it("hozir kimda: HQ / MARKET / uy filiali (nomi javobdan) / boshqa filial (admin so'raydi)", async () => {
    const { unmount } = renderWithProviders(<OrderMeta order={{ ...ORDER_95, holder_type: "HQ" }} role="admin" />);
    expect(row("meta-holder")).toHaveTextContent("Bosh ofisda");
    unmount();

    const second = renderWithProviders(<OrderMeta order={{ ...ORDER_95, holder_type: "MARKET" }} role="admin" />);
    expect(row("meta-holder")).toHaveTextContent("Marketga topshirildi");
    second.unmount();

    const third = renderWithProviders(
      <OrderMeta order={{ ...ORDER_95, holder_type: "BRANCH", holder_branch_id: "1" }} role="admin" />,
    );
    expect(row("meta-holder")).toHaveTextContent("Filialda: HQ Toshkent");
    third.unmount();

    renderWithProviders(<OrderMeta order={{ ...ORDER_95, holder_type: "BRANCH", holder_branch_id: "12" }} role="admin" />);
    await waitFor(() => expect(row("meta-holder")).toHaveTextContent("Filialda: Urganch filiali"));
  });

  it("bekor qilingan: «Hozir kimda» bosqich bilan birlashadi (taklif §3.3)", async () => {
    const at = new Date(Date.now() - 3 * 86_400_000 - 60_000).toISOString();
    const first = renderWithProviders(
      <OrderMeta order={{ ...ORDER_95, status: "cancelled", holder_type: "HQ", last_handover_at: at }} role="admin" />,
    );
    expect(row("meta-holder")).toHaveTextContent("Bekor · Bosh ofisda — HQ Toshkent · 3 kun");
    first.unmount();

    const second = renderWithProviders(
      <OrderMeta order={{ ...ORDER_95, status: "cancelled", holder_type: "BRANCH", holder_branch_id: "12" }} role="admin" />,
    );
    // Ro'yxatdagi `branch` boshqa filial — nom filial so'rovidan (admin).
    await waitFor(() => expect(row("meta-holder")).toHaveTextContent("Bekor · filialda — Urganch filiali"));
    second.unmount();

    renderWithProviders(<OrderMeta order={{ ...ORDER_95, status: "returned_to_market", holder_type: "MARKET" }} role="market" />);
    expect(row("meta-holder")).toHaveTextContent(/Marketga topshirildi — HQ Toshkent$/);
  });

  it("ega 2026-12-16: tafsilot sahifasida raqam va yetkazish turi qatorlari yo'q (sarlavhada / kartalarda bor)", () => {
    renderWithProviders(<OrderMeta order={ORDER_95} role="admin" showOrderNumber={false} showDelivery={false} />);
    expect(screen.queryByTestId("meta-id")).not.toBeInTheDocument();
    expect(screen.queryByTestId("meta-delivery")).not.toBeInTheDocument();
    expect(row("meta-holder")).toBeInTheDocument();
  });

  it("ega 2026-12-16: sotilgan — «Pul kimda» (sarlavhadagi belgi matni); `handover` yo'q — «Mijozga yetkazildi»", () => {
    const handover = {
      courier: { stage: "open", amount: 100000, handed: 0, open: 100000, to: "branch" },
      branch: { stage: "at_courier", amount: 100000, handed: 0, open: 100000, paid_to_market_by_branch: 0 },
    };
    const { unmount } = renderWithProviders(
      <OrderMeta order={{ ...ORDER_95, status: "sold", handover }} role="admin" />,
    );
    expect(row("meta-holder")).toHaveTextContent("Pul kimda");
    expect(row("meta-holder")).toHaveTextContent("Pul kuryerda");
    expect(row("meta-holder")).not.toHaveTextContent("Kuryerda: ");
    unmount();

    renderWithProviders(<OrderMeta order={{ ...ORDER_95, status: "sold" }} role="market" />);
    expect(row("meta-holder")).toHaveTextContent("Hozir kimda");
    expect(row("meta-holder")).toHaveTextContent("Mijozga yetkazildi");
  });

  it("kuryer biriktirilmagan — \"Hali biriktirilmagan\"", () => {
    renderWithProviders(<OrderMeta order={{ ...ORDER_95, courier_id: null, holder_type: "HQ" }} role="admin" />);
    expect(row("meta-courier")).toHaveTextContent("Hali biriktirilmagan");
  });

  it.each(["superadmin", "admin", "registrator"])(
    "⭐ 0Rn5U6AD: %s — filial (nom, tel), menejeri va kuryer kontakti javobdan, qo'shimcha so'rovsiz",
    (role) => {
      renderWithProviders(<OrderMeta order={ORDER_CONTACTS} role={role} />);
      expect(row("meta-branch")).toHaveTextContent("HQ Toshkent");
      expect(row("meta-branch").querySelector("a")!.getAttribute("href")).toBe("tel:+998712000001");
      expect(row("meta-branch-manager")).toHaveTextContent("Menejer Karim");
      expect(row("meta-branch-manager").querySelector("a")!.getAttribute("href")).toBe("tel:+998901112233");
      expect(row("meta-courier")).toHaveTextContent("Xorazm Courier");
      expect(row("meta-courier").querySelector("a")!.getAttribute("href")).toBe("tel:+998970000090");
      expect(row("meta-holder")).toHaveTextContent("Kuryerda: Xorazm Courier");
      for (const id of ["meta-branch", "meta-branch-manager", "meta-courier"]) {
        // Nishon telefonda 44px (zona): ko'rinadigan qator balandligi oshmaydi.
        expect(row(id).querySelector("a")!.className, id).toMatch(/min-h-11/);
      }
      expect(apiGet).not.toHaveBeenCalled();
    },
  );

  it("0Rn5U6AD: filial menejeri yo'q — «Biriktirilmagan»; filial nomi yo'q — qator baribir turadi («—»)", () => {
    const first = renderWithProviders(
      <OrderMeta order={{ ...ORDER_CONTACTS, branch: { ...ORDER_CONTACTS.branch, phone_number: null, manager: null } }} role="admin" />,
    );
    expect(row("meta-branch").querySelector("a")).toBeNull();
    expect(row("meta-branch-manager")).toHaveTextContent("Biriktirilmagan");
    first.unmount();

    renderWithProviders(<OrderMeta order={{ ...ORDER_CONTACTS, branch: null }} role="registrator" />);
    expect(row("meta-branch")).toHaveTextContent("—");
    expect(screen.queryByTestId("meta-branch-manager")).not.toBeInTheDocument();
  });

  it("0Rn5U6AD: eski javob (kontaktsiz) — filial nomi bor, menejer qatori yo'q, kuryer so'rovdan", async () => {
    renderWithProviders(<OrderMeta order={ORDER_95} role="admin" />);
    expect(row("meta-branch").querySelector("a")).toBeNull();
    expect(screen.queryByTestId("meta-branch-manager")).not.toBeInTheDocument();
    await waitFor(() => expect(row("meta-courier")).toHaveTextContent("Xorazm Courier"));
  });

  it("0Rn5U6AD: kuryer biriktirilmagan, filial kontakti bor — «Hali biriktirilmagan», filial o'z o'rnida", () => {
    renderWithProviders(
      <OrderMeta order={{ ...ORDER_CONTACTS, courier_id: null, courier: null, holder_type: "HQ" }} role="registrator" />,
    );
    expect(row("meta-courier")).toHaveTextContent("Hali biriktirilmagan");
    expect(row("meta-branch-manager")).toHaveTextContent("Menejer Karim");
  });

  it("⭐ 0Rn5U6AD: market — backend kontakt yuborsa ham filial telefoni/menejeri va kuryer telefoni chizilmaydi", () => {
    renderWithProviders(<OrderMeta order={ORDER_CONTACTS} role="market" />);
    expect(row("meta-branch")).toHaveTextContent("HQ Toshkent");
    expect(row("meta-branch").querySelector("a")).toBeNull();
    expect(screen.queryByTestId("meta-branch-manager")).not.toBeInTheDocument();
    expect(row("meta-courier")).toHaveTextContent("#93");
    expect(row("meta-courier").querySelector("a")).toBeNull();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it("nom so'rovi yiqilsa — #id qoladi (yolg'on nom emas)", async () => {
    apiGet.mockImplementation(() => Promise.reject(new Error("403")));
    renderWithProviders(<OrderMeta order={ORDER_95} role="manager" />);
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    expect(row("meta-courier")).toHaveTextContent("#93");
    expect(within(row("meta-courier")).queryByText(/Courier/)).not.toBeInTheDocument();
  });

  describe("2026-11-16 «Operator» qatori", () => {
    it("⭐ operator tanlangan — ismi, biriktirish amali yo'q bo'lsa tugma ham yo'q", () => {
      renderWithProviders(
        <OrderMeta order={{ ...ORDER_95, operator_id: "412", operator: "Aziza Karimova" }} role="admin" />,
      );
      expect(row("meta-operator")).toHaveTextContent("Operator");
      expect(row("meta-operator")).toHaveTextContent("Aziza Karimova");
    });

    it("⭐ operator yo'q — «Tanlanmagan» + sahifa bergan amal (Biriktirish)", () => {
      renderWithProviders(
        <OrderMeta
          order={{ ...ORDER_95, operator_id: null, operator: null }}
          role="registrator"
          operatorAction={<button data-testid="assign-btn">Biriktirish</button>}
        />,
      );
      expect(row("meta-operator")).toHaveTextContent("Tanlanmagan");
      expect(screen.getByTestId("assign-btn")).toBeInTheDocument();
    });

    it("erkin matn (ro'yxatdan tanlanmagan) — matn ko'rinadi", () => {
      renderWithProviders(<OrderMeta order={{ ...ORDER_95, operator: "Qo'lda Yozilgan" }} role="market" />);
      expect(row("meta-operator")).toHaveTextContent("Qo'lda Yozilgan");
    });

    it("integratsiya buyurtmasi (`external_…`) va kuryer — qator yo'q", () => {
      const { unmount } = renderWithProviders(
        <OrderMeta order={{ ...ORDER_95, operator: "external_uzum" }} role="admin" />,
      );
      expect(screen.queryByTestId("meta-operator")).toBeNull();
      unmount();
      renderWithProviders(<OrderMeta order={{ ...ORDER_95, operator: "Aziza" }} role="courier" />);
      expect(screen.queryByTestId("meta-operator")).toBeNull();
    });
  });
});

describe("OrderParentBanner", () => {
  it("parent_order_id bo'lsa — matn va asosiy buyurtmaga havola", () => {
    renderWithProviders(<OrderParentBanner parentOrderId="95" />);
    const banner = screen.getByTestId("order-parent-banner");
    // Ega 2026-12-16: ichki id emas — yorliqdagi raqam («EL-» + (id + 100000)).
    expect(banner).toHaveTextContent("Bu buyurtma №EL-100095 ning qisman sotuvidan qolgan qismi");
    expect(banner.querySelector("a")!.getAttribute("href")).toBe("/orders/edit/95");
  });

  it("yo'q bo'lsa — hech narsa", () => {
    const { container } = renderWithProviders(<OrderParentBanner parentOrderId={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
