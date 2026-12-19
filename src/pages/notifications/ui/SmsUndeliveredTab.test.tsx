import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import SmsUndeliveredTab from "./SmsUndeliveredTab";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("../../../shared/api/api", () => ({ api }));

const ITEM = {
  id: "41",
  to: "+998901112233",
  message_class: "transactional",
  template_code: "order.delivered",
  text: "Buyurtmangiz yetkazildi",
  reason: "not_delivered",
  attempts: 1,
  created_at: "2026-12-19T05:00:00.000Z",
  sent_at: "2026-12-19T05:00:05.000Z",
  campaign_id: null,
  notification_id: "9",
  retried_id: null,
  retryable: true,
  not_retryable_reason: null,
};
const OTP = {
  ...ITEM,
  id: "42",
  to: "+998907776655",
  message_class: "security",
  template_code: "otp.login",
  text: null,
  reason: "provider_error",
  retryable: false,
  not_retryable_reason: "security",
};
const RETRIED = { ...ITEM, id: "43", retried_id: "77", retryable: false, not_retryable_reason: "already_retried" };

const page = (items: unknown[], total = items.length) => ({
  data: { items, meta: { page: 1, limit: 20, total, totalPages: 1 } },
});

describe("SmsUndeliveredTab — yetkazilmagan SMS'lar (2026-12-19 BE-10)", () => {
  beforeEach(() => {
    api.get.mockReset().mockResolvedValue(page([ITEM, OTP, RETRIED]));
    api.post.mockReset().mockResolvedValue({ data: { id: "78", retried_from: "41", scheduled_at: null, cost: 95 } });
  });

  it("qatorlar: raqam, tur, sabab; OTP matni yashirin; faqat ruxsat etilganda «Qayta yuborish»", async () => {
    renderWithProviders(<SmsUndeliveredTab />);
    const table = await screen.findByRole("table", { name: "Yetkazilmagan SMS'lar" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(3);

    expect(rows[0]).toHaveTextContent("Buyurtmangiz yetkazildi");
    expect(rows[0]).toHaveTextContent("Operator yetkazmadi");
    expect(rows[0]).toHaveTextContent("Xizmat xabari");
    expect(within(rows[0]).getByRole("button", { name: /qayta yuborish/i })).toBeInTheDocument();

    expect(rows[1]).toHaveTextContent("Maxfiy (kod yoki parol) — ko'rsatilmaydi");
    expect(rows[1]).toHaveTextContent("Kod qayta yuborilmaydi");
    expect(within(rows[1]).queryByRole("button")).not.toBeInTheDocument();

    expect(rows[2]).toHaveTextContent("Qayta yuborilgan");
    expect(within(rows[2]).queryByRole("button")).not.toBeInTheDocument();

    // Sukut — oxirgi 7 kun (Toshkent kunlari), 1-sahifa, 20 ta.
    const params = api.get.mock.calls[0][1].params;
    expect(params).toMatchObject({ page: 1, limit: 20 });
    expect(params.from).toMatch(/T00:00:00\+05:00$/);
    expect(params.search).toBeUndefined();
  });

  it("qayta yuborish: tasdiq oynasi → POST …/41/retry, xabar, ro'yxat qayta so'raladi", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SmsUndeliveredTab />);
    await user.click(await screen.findByRole("button", { name: /\+998 90 111 22 33.*qayta yuborish/i }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("SMS qayta yuborilsinmi?");
    expect(dialog).toHaveTextContent("Bir SMS faqat bir marta qayta yuboriladi");
    const callsBefore = api.get.mock.calls.length;
    await user.click(within(dialog).getByRole("button", { name: "Qayta yuborish" }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith("notifications/sms/undelivered/41/retry"));
    expect(await screen.findByText("SMS navbatga qo'yildi")).toBeInTheDocument();
    await waitFor(() => expect(api.get.mock.calls.length).toBeGreaterThan(callsBefore));
  });

  it("backend rad etsa (409) — sabab oyna ichida, oyna ochiq qoladi", async () => {
    api.post.mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { message: "Bu SMS allaqachon qayta yuborilgan" } },
    });
    const user = userEvent.setup();
    renderWithProviders(<SmsUndeliveredTab />);
    await user.click(await screen.findByRole("button", { name: /\+998 90 111 22 33.*qayta yuborish/i }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Qayta yuborish" }));
    expect(await within(dialog).findByText(/allaqachon qayta yuborilgan/)).toBeInTheDocument();
    expect(screen.queryByText("SMS navbatga qo'yildi")).not.toBeInTheDocument();
  });

  it("raqam bo'yicha qidiruv — faqat raqamlar, kamida 4 tasi; filtr bo'sh natijasida «Filtrni tozalash»", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SmsUndeliveredTab />);
    await screen.findByRole("table");
    api.get.mockResolvedValue(page([]));

    await user.type(screen.getByRole("searchbox", { name: "Raqam bo'yicha qidirish" }), "90 777-66");
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith(
        "notifications/sms/undelivered",
        expect.objectContaining({ params: expect.objectContaining({ search: "9077766", page: 1 }) }),
      ),
    );
    expect(await screen.findByText("Filtr bo'yicha hech narsa topilmadi")).toBeInTheDocument();
    api.get.mockResolvedValue(page([ITEM]));
    await user.click(screen.getByRole("button", { name: "Filtrni tozalash" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(api.get.mock.calls.at(-1)?.[1].params.search).toBeUndefined();
  });

  it("davr: tez tanlovda «Barchasi» yo'q (davr doim bor), «Bu oy» so'rovni o'zgartiradi", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SmsUndeliveredTab />);
    await screen.findByRole("table");

    await user.click(screen.getByRole("button", { name: /^Davr/ }));
    const presets = within(screen.getByRole("dialog")).getByRole("group", { name: "Tez tanlov" });
    expect(within(presets).getAllByRole("button").map((chip) => chip.textContent)).toEqual([
      "Bugun",
      "Bu hafta",
      "Bu oy",
    ]);

    await user.click(within(presets).getByRole("button", { name: "Bu oy" }));
    await waitFor(() => expect(api.get.mock.calls.at(-1)?.[1].params.from).toMatch(/-01T00:00:00\+05:00$/));
  });

  it("bo'sh davr — «Yetkazilmagan SMS yo'q»", async () => {
    api.get.mockResolvedValue(page([]));
    renderWithProviders(<SmsUndeliveredTab />);
    expect(await screen.findByText("Yetkazilmagan SMS yo'q")).toBeInTheDocument();
  });
});
