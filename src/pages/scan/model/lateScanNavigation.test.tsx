import { Suspense, type ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserRouter, Link, Route, Routes, useNavigate } from "react-router-dom";
import { lazy } from "../../../shared/lib/lazy";
import { SCANNER_ROUTE } from "./routes";
import { useMailModeScan } from "./useMailModeScan";
import { useScanRedirect } from "./useScanRedirect";
import { SCAN_OPEN_DELAY_MS, useUniversalScan } from "./useUniversalScan";

/**
 * Sekin internet: skan (yoki amal) dan keyin darhol boshqa bo'lim bosildi, fayli hali yuklanmoqda. Skanerning kechikkan
 * o'tishi foydalanuvchini tanlagan bo'limidan qaytarib olmasin. Keyingi SKAN esa avvalgisidan ustun qoladi (#97).
 */
const fetchMock = vi.hoisted(() => vi.fn());
vi.mock("../lib/scanResource", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/scanResource")>()),
  fetchScanDetail: fetchMock,
}));
vi.mock("../../../shared/lib/scanner/feedback", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../shared/lib/scanner/feedback")>()),
  playScanFeedback: vi.fn().mockResolvedValue(undefined),
}));

const ORDER_A = "a".repeat(24);
const ORDER_B = "b".repeat(24);
const REDIRECT_MS = 2_000;

const InfoScanPage = () => {
  const { handleScan, opening } = useUniversalScan();
  return (
    <>
      <button type="button" onClick={() => void handleScan(ORDER_A, "camera")}>skan</button>
      <button type="button" onClick={() => void handleScan(ORDER_B, "camera")}>ikkinchi skan</button>
      <p>{opening ? "ochilmoqda" : "tayyor"}</p>
    </>
  );
};
const MailScanPage = () => {
  const navigate = useNavigate();
  const { handleScan, opening } = useMailModeScan({ onOpen: (mail) => void navigate(`/mails/${mail.id}`) });
  return (
    <>
      <button type="button" onClick={() => void handleScan("POST-ABC-12345", "camera", "send")}>skan</button>
      <p>{opening ? "ochilmoqda" : "tayyor"}</p>
    </>
  );
};
const RedirectPage = () => {
  const schedule = useScanRedirect(REDIRECT_MS);
  return <button type="button" onClick={schedule}>skan</button>;
};

const PendingPage = lazy(() => new Promise<{ default: () => ReactElement }>(() => {}));
const setup = (Page: () => ReactElement, path: string) => {
  window.history.replaceState(null, "", path);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BrowserRouter>
        <Link to="/orders">Buyurtmalar</Link>
        <Suspense fallback={<p>fallback</p>}>
          <Routes>
            <Route path={path} element={<Page />} />
            <Route path="*" element={<PendingPage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>,
  );
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const goToOrders = () => fireEvent.click(screen.getByRole("link", { name: "Buyurtmalar" }));
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const path = () => window.location.pathname;

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset().mockImplementation((token: string) =>
    Promise.resolve(
      token.startsWith("POST-")
        ? { type: "post", data: { id: "77", status: "new" } }
        : { type: "order", data: { id: "10226", status: "waiting" } },
    ),
  );
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

describe.each([
  ["«Ma'lumot» skani", InfoScanPage, SCANNER_ROUTE, SCAN_OPEN_DELAY_MS, `/scan/${ORDER_A}`],
  ["pochta rejimi skani", MailScanPage, SCANNER_ROUTE, SCAN_OPEN_DELAY_MS, "/mails/77"],
  ["amaldan keyin skanerga qaytish", RedirectPage, "/scan/tok", REDIRECT_MS, SCANNER_ROUTE],
])("%s", (_name, Page, from, delay, to) => {
  it("⭐ keyin boshqa bo'lim bosilsa — o'sha bo'lim ustun", async () => {
    setup(Page, from);
    press("skan");
    goToOrders();
    await wait(delay * 2);
    expect(path()).toBe("/orders");
    expect(screen.queryByText("ochilmoqda")).not.toBeInTheDocument();
  });

  it("boshqa bo'lim bosilmasa — avvalgidek ochiladi", async () => {
    setup(Page, from);
    press("skan");
    await wait(delay * 2);
    expect(path()).toBe(to);
  });
});

it("⭐ birinchi natija sahifasi yuklanayotganda keyingi kod o'qilsa — oxirgi skan ochiladi (#97)", async () => {
  setup(InfoScanPage, SCANNER_ROUTE);
  press("skan");
  await wait(SCAN_OPEN_DELAY_MS * 2);
  expect(path()).toBe(`/scan/${ORDER_A}`);
  press("ikkinchi skan");
  await wait(SCAN_OPEN_DELAY_MS * 2);
  expect(path()).toBe(`/scan/${ORDER_B}`);
});
