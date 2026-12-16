import { act } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { Route, Routes } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import NewOrderUpdate from "./new_orderUpdate";
import { renderWithProviders } from "../../../test/test-utils";
import { api } from "../../../shared/api/api";
import { installBrowserTranslateGuard } from "../../../shared/lib/browserTranslateGuard";

/**
 * 2026-12-16 shikoyati: kuryer va marketlarda buyurtmaga kirganda «Kutilmagan xato» (telefonda Chrome sahifani ruschaga
 * tarjima qilgan). Tarjima matn tugunlarini `<font>` bilan almashtiradi; buyurtma ma'lumoti yangilanganda React
 * asl tugunni olib tashlay olmay yiqilardi (`shared/lib/browserTranslateGuard.ts`).
 */

let metaGetSpy: MockInstance;
beforeEach(() => {
  metaGetSpy = vi.spyOn(api, "get").mockResolvedValue({ data: null });
});
afterEach(() => metaGetSpy.mockRestore());

// Buyurtma ma'lumoti tashqi omborda — test uni almashtirib, sahifani qayta chizdiradi (refetch / boshqa buyurtma).
const orderStore = vi.hoisted(() => {
  let order: Record<string, unknown> = {};
  const listeners = new Set<() => void>();
  return {
    get: () => order,
    set: (next: Record<string, unknown>) => {
      order = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
});

const idleMutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false };
vi.mock("./detail/aiTrace/OrderAiTrace", () => ({ OrderAiTraceRow: () => null }));
vi.mock("../../../entities/orders", () => ({
  useOrders: () => ({
    useGetOrderById: () => {
      const order = useSyncExternalStore(orderStore.subscribe, orderStore.get);
      return { data: { data: order }, isLoading: false };
    },
    updateNewOrder: idleMutation,
    SellOrder: idleMutation,
    PartlySellOrder: idleMutation,
    CancelOrder: idleMutation,
    RollbackOrder: idleMutation,
  }),
}));
vi.mock("../../../entities/user/api/userApi", () => ({ useUser: () => ({ updateUser: idleMutation }) }));
vi.mock("../../../entities/logistics/api/logisticsApi", () => ({
  useLogistics: () => ({ useGetRegions: () => ({ data: undefined }), useGetDistricts: () => ({ data: undefined }) }),
}));
vi.mock("../../../widgets/order-tracking", () => ({ OrderTracking: () => null }));

const baseOrder = {
  id: "1251175",
  where_deliver: "address",
  total_price: 100000,
  to_be_paid: 100000,
  paid_amount: 0,
  comment: null,
  address: "Mustaqillik 1",
  customer: { id: "c1", name: "Ali Valiyev", phone_number: "+998901234567" },
  items: [{ id: "i1", quantity: 2, product_id: "8", product: { id: "8", name: "Krossovka" } }],
};

const NEW = { status: "new", holder_type: "BRANCH", holder_courier_id: null, courier_id: null, post_id: null };
const CANCELLED = { status: "cancelled", holder_type: "COURIER", holder_courier_id: "user-1", comment: "Mijoz rad etdi" };
const STATES: Record<string, unknown>[] = [
  NEW,
  { status: "received", holder_type: "BRANCH", holder_courier_id: null, courier_id: null, post_id: null },
  { status: "on the road", holder_type: "BRANCH", post_id: "90" },
  { status: "waiting", holder_type: "COURIER", holder_courier_id: "user-1", courier_id: "user-1", post_id: "90" },
  { status: "sold", paid_amount: 100000, to_be_paid: 0, holder_type: "COURIER", holder_courier_id: "user-1" },
  { status: "partly_paid", paid_amount: 50000, to_be_paid: 50000 },
  CANCELLED,
  { status: "cancelled (sent)", holder_type: "BRANCH" },
  { status: "closed" },
  { status: "paid", paid_amount: 100000, to_be_paid: 0 },
];

/** Chrome tarjimasi kabi: har matn tuguni `<font><font>tarjima</font></font>` bilan almashtiriladi. */
const translatePage = (root: Node) => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.nodeValue?.trim() && node.parentNode?.nodeName !== "FONT") texts.push(node);
  }
  for (const text of texts) {
    const outer = document.createElement("font");
    const inner = document.createElement("font");
    inner.textContent = `[ru] ${text.nodeValue}`;
    outer.appendChild(inner);
    text.parentNode!.replaceChild(outer, text);
  }
};

const renderAs = (role: "courier" | "market") =>
  renderWithProviders(
    <Routes>
      <Route path="/orders/edit/:orderId" element={<NewOrderUpdate />} />
    </Routes>,
    {
      route: "/orders/edit/1251175",
      preloadedState: {
        role: { id: "user-1", role, region: null, name: role },
        user: {
          user: { id: "user-1", role },
          isAuthenticated: true,
          accessToken: null,
          loading: false,
          isAppInitializing: false,
          error: null,
        },
      } as never,
    },
  );

/** `from` holatini chizadi, sahifani «tarjima qiladi», keyin `to` ga yangilaydi; yiqilishlarni qaytaradi. */
const transition = (container: HTMLElement, from: Record<string, unknown>, to: Record<string, unknown>) => {
  const errors: string[] = [];
  const onError = (event: ErrorEvent) => {
    errors.push(String(event.error));
    event.preventDefault();
  };
  window.addEventListener("error", onError);
  try {
    act(() => orderStore.set({ ...baseOrder, ...from }));
    translatePage(container);
    act(() => orderStore.set({ ...baseOrder, ...to }));
  } catch (error) {
    errors.push(String(error));
  } finally {
    window.removeEventListener("error", onError);
  }
  return errors;
};

describe("buyurtma sahifasi brauzer tarjimasida — himoyasiz", () => {
  it("market: «Yangi» → «Bekor qilingan» yangilanishi NotFoundError bilan yiqiladi (shikoyat sababi)", () => {
    orderStore.set({ ...baseOrder, ...NEW });
    const { container } = renderAs("market");

    expect(transition(container, NEW, CANCELLED).join("\n")).toMatch(/NotFoundError/);
  });
});

describe("buyurtma sahifasi brauzer tarjimasida — himoya bilan (main.tsx)", () => {
  let uninstall: () => void;
  beforeAll(() => {
    uninstall = installBrowserTranslateGuard();
  });
  afterAll(() => uninstall());

  it("market: «Yangi» → «Bekor qilingan» — yiqilmaydi, yangi bloklar sahifada", () => {
    orderStore.set({ ...baseOrder, ...NEW });
    const { container } = renderAs("market");

    expect(transition(container, NEW, CANCELLED)).toEqual([]);
    // Yangi qo'shilgan bloklar ko'rinadi. Tarjima almashtirgan eski matn (masalan holat yorlig'i) eskirib qolishi
    // mumkin — bu brauzer tarjimasining o'zi; to'g'ri yo'l ilovaning ruscha tili (`<html lang>`, `i18n.ts`).
    expect(container.textContent).toContain("Qaytarish yo'li");
    expect(container.textContent).toContain("Mijoz rad etdi");
  });

  it.each(["courier", "market"] as const)("%s: istalgan holatdan istalgan holatga — yiqilmaydi", (role) => {
    orderStore.set({ ...baseOrder, ...NEW });
    const { container } = renderAs(role);

    const failures: string[] = [];
    for (const from of STATES) {
      for (const to of STATES) {
        const errors = transition(container, from, to);
        if (errors.length) failures.push(`${String(from.status)} → ${String(to.status)}: ${errors[0].slice(0, 120)}`);
      }
    }
    expect(failures).toEqual([]);
  });
});
