import { render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import i18n, { i18nReady } from "../../../i18n";
import { SendToPostBar } from "./SendToPostBar";

const bar = (props: Partial<Parameters<typeof SendToPostBar>[0]> = {}) => (
  <SendToPostBar
    destination="hq"
    total={120}
    selectedCount={0}
    pending={false}
    phone
    onSendAll={vi.fn()}
    onSendSelected={vi.fn()}
    onClear={vi.fn()}
    {...props}
  />
);

describe("SendToPostBar", () => {
  beforeAll(async () => {
    await i18nReady;
    await i18n.changeLanguage("uz");
  });

  it("⭐ telefon: qisqa matn (360 px ga sig'adi), ekran o'quvchiga — qayerga ekani bilan to'liq", () => {
    render(bar());
    const button = screen.getByRole("button", { name: "Hammasini Bosh ofisga jo'natish — 120 ta" });
    expect(button).toHaveTextContent(/^Hammasini jo'natish — 120 ta$/);
  });

  it("⭐ telefon, tanlov bor: ikki tugma yonma-yon — qisqa va ikonkasiz, nomlari to'liq", () => {
    render(bar({ selectedCount: 108 }));
    const all = screen.getByRole("button", { name: "Hammasini Bosh ofisga jo'natish — 120 ta" });
    const selected = screen.getByRole("button", { name: "Tanlanganlarni jo'natish — 108 ta" });
    expect([all.textContent, selected.textContent]).toEqual(["Hammasi — 120", "Jo'natish — 108"]);
    expect(selected.querySelector("svg")).toBeNull();
  });

  it("desktop — to'liq matn; son noma'lum — «Hammasini …» yo'q, tanlangani bo'lsa faqat o'shaniki", () => {
    const { rerender, container } = render(bar({ phone: false }));
    expect(screen.getByRole("button")).toHaveTextContent("Hammasini Bosh ofisga jo'natish — 120 ta");
    rerender(bar({ total: null }));
    expect(container).toBeEmptyDOMElement();
    rerender(bar({ total: null, selectedCount: 2 }));
    const region = screen.getByRole("region", { name: "Tanlangan buyurtmalar" });
    expect(within(region).getAllByRole("button").map((item) => item.textContent)).toEqual([
      "Tanlovni bekor qilish",
      "Jo'natish — 2",
    ]);
  });
});
