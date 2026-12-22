import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getActiveScanTarget } from "../../../../shared/lib/scanner/scanTargets";
import { renderWithProviders } from "../../../../test/test-utils";
import CancelledQuickReceive from "./CancelledQuickReceive";

/**
 * CY4FfGex — «Pochta → Rad etilgan → Universal qabul»: kod → `POST post/cancel/hq-receive`, natija ro'yxatda
 * (yangisi tepada), ovoz `playScanFeedback`; oyna yopilmaydi, ketma-ket skanlar.
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock("../../../../shared/api/api", () => ({ api: http, API_TIMEOUT_MS: 20_000, LONG_REQUEST_TIMEOUT_MS: 120_000 }));

const feedback = vi.hoisted(() => vi.fn());
vi.mock("../../../../shared/lib/scanner/feedback", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../shared/lib/scanner/feedback")>()),
  playScanFeedback: feedback,
}));

const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
const httpError = (status: number, data: unknown) =>
  new AxiosError(`Request failed with status code ${status}`, AxiosError.ERR_BAD_REQUEST, config, {}, {
    status,
    statusText: "",
    headers: {},
    config,
    data,
  } as AxiosResponse);

const received = (overrides: Record<string, unknown> = {}) => ({
  data: {
    statusCode: 200,
    data: {
      order_id: "81",
      qr_code_token: "tok-81",
      result: "received",
      source: "branch",
      from_branch: { id: "10", name: "Samarqand" },
      post_id: null,
      post_closed: null,
      remaining_count: null,
      order: { id: "81", order_number: "EL-100081", customer: { name: "Ali Valiyev" } },
      ...overrides,
    },
  },
});

const typeManual = async (value: string) => {
  const user = userEvent.setup();
  const input = screen.getByRole("textbox", { name: "Buyurtma raqami yoki QR kod" });
  await user.clear(input);
  await user.type(input, value);
  await user.click(screen.getByRole("button", { name: "Qabul qilish" }));
};

const rows = () => within(screen.getByRole("list", { name: "Skanerlanganlar" })).getAllByRole("listitem");

describe("CancelledQuickReceive", () => {
  beforeEach(() => {
    http.post.mockReset();
    feedback.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("qo'lda EL-raqam → order_id bilan so'rov; «Filialdan qabul qilindi: Samarqand», muvaffaqiyat ovozi", async () => {
    http.post.mockResolvedValue(received());
    renderWithProviders(<CancelledQuickReceive />);
    expect(screen.getByText("Hali skanerlanmadi")).toBeInTheDocument();

    await typeManual("EL-100081");

    expect(http.post).toHaveBeenCalledWith("post/cancel/hq-receive", { order_id: "81" });
    await waitFor(() => expect(rows()[0]).toHaveAttribute("data-status", "received"));
    expect(rows()[0]).toHaveTextContent("EL-100081 · Ali Valiyev");
    expect(rows()[0]).toHaveTextContent("Filialdan qabul qilindi: Samarqand");
    expect(feedback).toHaveBeenLastCalledWith("success", "EL-100081 · Ali Valiyev — bosh ofisga qabul qilindi", "manual", { voice: "received" });
    // Maydon tozalandi — keyingi kod uchun tayyor.
    expect(screen.getByRole("textbox", { name: "Buyurtma raqami yoki QR kod" })).toHaveValue("");
  });

  it("pochtadan qabul: «Pochta №90 dan qabul qilindi — pochta yopildi»", async () => {
    http.post.mockResolvedValue(received({ source: "post", post_id: "90", post_closed: true, from_branch: null }));
    renderWithProviders(<CancelledQuickReceive />);
    await typeManual("100081");
    await waitFor(() => expect(rows()[0]).toHaveTextContent("Pochta №90 dan qabul qilindi — pochta yopildi"));
  });

  it.each([
    ["filial kuryeri", { from_courier: { id: "15", name: "Jasur Karimov" } }, "Kuryerdan qabul qilindi: Jasur Karimov · Samarqand"],
    [
      "Bosh ofis kuryeri",
      { from_courier: { id: "15", name: "Jasur Karimov" }, from_branch: null },
      "Kuryerdan qabul qilindi: Jasur Karimov",
    ],
    ["ismi topilmagan kuryer", { from_courier: { id: "15", name: null } }, "Kuryerdan qabul qilindi"],
  ])("kuryerdagi bekor (ega 2026-12-21), %s — «%s»", async (_label, overrides, text) => {
    http.post.mockResolvedValue(received({ source: "courier", ...overrides }));
    renderWithProviders(<CancelledQuickReceive />);
    await typeManual("81");
    await waitFor(() => expect(rows()[0]).toHaveAttribute("data-status", "received"));
    expect(rows()[0]).toHaveTextContent(text);
    expect(rows()[0]).not.toHaveTextContent("filialidan");
    expect(feedback).toHaveBeenLastCalledWith("success", "EL-100081 · Ali Valiyev — bosh ofisga qabul qilindi", "manual", { voice: "received" });
  });

  it("ikkinchi skan — «allaqachon», xato emas (takror ovozi)", async () => {
    http.post.mockResolvedValue(received({ result: "already_received", source: null, from_branch: null }));
    renderWithProviders(<CancelledQuickReceive />);
    await typeManual("81");
    await waitFor(() => expect(rows()[0]).toHaveAttribute("data-status", "already"));
    expect(rows()[0]).toHaveTextContent("Allaqachon bosh ofisda qabul qilingan");
    expect(feedback).toHaveBeenLastCalledWith("duplicate", expect.stringContaining("allaqachon"), "manual");
  });

  it.each([
    // Eski backend (deploy oralig'i) — yangi backend bu sababni endi bermaydi.
    ["cancelled_with_courier", "Buyurtma kuryerda — kuryer filialga topshirgach skanerlang"],
    ["cancelled_in_transit_to_branch", "Buyurtma filialga ketayotgan qaytish pochtasida — filial qabul qilsin"],
    ["order_not_cancelled", "Buyurtma bekor qilinmagan — bosh ofis qabul qila olmaydi"],
  ])("rad %s — o'zbekcha sabab, xato ovozi", async (reason, text) => {
    http.post.mockRejectedValue(httpError(400, { statusCode: 400, message: "x", data: { reason } }));
    renderWithProviders(<CancelledQuickReceive />);
    await typeManual("81");
    await waitFor(() => expect(rows()[0]).toHaveAttribute("data-status", "rejected"));
    expect(rows()[0]).toHaveTextContent(text);
    expect(feedback).toHaveBeenLastCalledWith("error", text, "manual");
  });

  it("noma'lum sabab — backend matni; 404 — «Buyurtma topilmadi»", async () => {
    http.post
      .mockRejectedValueOnce(httpError(400, { statusCode: 400, message: "Backend matni", data: { reason: "new_reason" } }))
      .mockRejectedValueOnce(httpError(404, { statusCode: 404, message: "Buyurtma topilmadi" }));
    renderWithProviders(<CancelledQuickReceive />);
    await typeManual("81");
    await waitFor(() => expect(rows()[0]).toHaveTextContent("Backend matni"));
    await typeManual("82");
    await waitFor(() => expect(rows()[0]).toHaveTextContent("Buyurtma topilmadi"));
    expect(feedback).toHaveBeenLastCalledWith("missing", "EL-100082 — buyurtma topilmadi", "manual", { voice: "notFound" });
    expect(rows()).toHaveLength(2);
  });

  it("server javob bermadi (503) — «qayta skanerlang», qayta skan yana so'rov yuboradi", async () => {
    http.post.mockRejectedValueOnce(httpError(503, { statusCode: 503 })).mockResolvedValueOnce(received());
    renderWithProviders(<CancelledQuickReceive />);
    await typeManual("81");
    await waitFor(() => expect(rows()[0]).toHaveTextContent("Server javob bermadi — qayta skanerlang"));
    await typeManual("81");
    await waitFor(() => expect(rows()[0]).toHaveAttribute("data-status", "received"));
    expect(http.post).toHaveBeenCalledTimes(2);
  });

  it("so'rov ketayotganda o'sha kod — ikkinchi so'rov yo'q; qabuldan keyin 3 s ichida — so'rovsiz «takror»", async () => {
    let resolve: (value: unknown) => void = () => {};
    http.post.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    renderWithProviders(<CancelledQuickReceive />);

    await typeManual("81");
    await typeManual("EL-100081");
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(feedback).toHaveBeenLastCalledWith("duplicate", "EL-100081 — qabul qilinmoqda, kuting", "manual", { voice: "wait" });

    resolve(received());
    await waitFor(() => expect(rows()[0]).toHaveAttribute("data-status", "received"));
    await typeManual("81");
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(feedback).toHaveBeenLastCalledWith("duplicate", "EL-100081 — hozirgina qabul qilindi", "manual");
  });

  it("kamera (markaziy tugma): maqsad «Universal qabul», /scan/ havolasidan token; begona havola — so'rovsiz", async () => {
    http.post.mockResolvedValue(received());
    renderWithProviders(<CancelledQuickReceive />);
    const target = getActiveScanTarget();
    expect(target?.title).toBe("Universal qabul");

    void target?.onScan(`${window.location.origin}/scan/tok-81`, "camera");
    await waitFor(() => expect(http.post).toHaveBeenCalledWith("post/cancel/hq-receive", { qr_token: "tok-81" }));
    await waitFor(() => expect(getActiveScanTarget()?.list?.[0]?.tone).toBe("success"));

    void getActiveScanTarget()?.onScan("https://shop.example.com/product/48213", "camera");
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(feedback).toHaveBeenLastCalledWith("missing", "Kod o'qilmadi — Elchi yorlig'ini skanerlang", "camera", { voice: "invalid" });
  });

  it("server 404 bergan kod qayta skanlansa — so'rovsiz o'sha «topilmadi», ro'yxatga ikkinchi qator tushmaydi", async () => {
    http.post.mockRejectedValue(httpError(404, { statusCode: 404, message: "Buyurtma topilmadi" }));
    renderWithProviders(<CancelledQuickReceive />);

    void getActiveScanTarget()?.onScan("tok-404", "camera");
    await waitFor(() => expect(rows()[0]).toHaveAttribute("data-status", "rejected"));
    feedback.mockClear();
    void getActiveScanTarget()?.onScan("tok-404", "camera");

    expect(http.post).toHaveBeenCalledTimes(1);
    expect(feedback).toHaveBeenCalledWith("missing", expect.stringContaining("buyurtma topilmadi"), "camera", { voice: "notFound" });
    expect(rows()).toHaveLength(1);

    void getActiveScanTarget()?.onScan("tok-404", "manual");
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(2));
  });

  it("noto'g'ri qo'lda qiymat — maydon xatosi, so'rov yo'q", async () => {
    renderWithProviders(<CancelledQuickReceive />);
    await typeManual("EL-81");
    expect(screen.getByRole("alert")).toHaveTextContent("Buyurtma raqamini (EL-100081) yoki QR kodni kiriting");
    expect(http.post).not.toHaveBeenCalled();
  });
});
