import { screen } from "@testing-library/react";
import { readCancelUnreceived } from "../model/cancelUnreceived";
import { renderWithProviders } from "../../../test/test-utils";
import { CancelUnreceivedTag } from "./CancelUnreceivedTag";

/** Ega 2026-12-20: kuryer qaysi bekor buyurtmasi qachon qabul qilinmaganini o'zi ko'rib turadi. */
const order = (over: Record<string, unknown> = {}, mark: Record<string, unknown> = {}) => ({
  status: "cancelled",
  holder_type: "COURIER",
  cancel_unreceived: {
    at: "2026-12-20T10:15:00.000Z",
    post_id: "2476",
    holder_type: "COURIER",
    by_hq: true,
    by_branch_id: "1",
    by_branch_name: null,
    ...mark,
  },
  ...over,
});

describe("CancelUnreceivedTag", () => {
  it("⭐ kim, qaysi pochtada va qachon — bosmasdan ko'rinadi", () => {
    renderWithProviders(<CancelUnreceivedTag order={order()} />);
    const tag = screen.getByTestId("cancel-unreceived");
    expect(tag).toHaveTextContent("Qabul qilinmadi");
    expect(tag).toHaveTextContent("Bosh ofis · Pochta №2476 · ");
    expect(tag).toHaveTextContent("15:15");
  });

  it("filial qabul qilmagan — filial nomi; filialga qaytgani filial ro'yxatida", () => {
    renderWithProviders(
      <CancelUnreceivedTag order={order({}, { by_hq: false, by_branch_name: "Navoiy filiali" })} />,
    );
    expect(screen.getByTestId("cancel-unreceived")).toHaveTextContent(
      "Navoiy filiali · Pochta №2476",
    );
    expect(
      readCancelUnreceived(order({ holder_type: "BRANCH" }, { holder_type: "BRANCH" })),
    ).not.toBeNull();
  });

  it.each([
    ["belgi yo'q", { cancel_unreceived: null }],
    ["qayta jo'natilgan", { status: "cancelled (sent)" }],
    ["qayta jo'natilgan (kuryer ro'yxati shakli)", { transport_status: "cancelled (sent)" }],
    ["tiklangan", { status: "waiting" }],
    ["boshqa ushlovchida", { holder_type: "HQ" }],
  ])("%s — hech narsa", (_name, over) => {
    const { container } = renderWithProviders(<CancelUnreceivedTag order={order(over)} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("sana buzuq — belgi sanasiz chiqadi", () => {
    expect(readCancelUnreceived(order({}, { at: "xato" }))).toMatchObject({
      at: null,
      postId: "2476",
    });
  });
});
