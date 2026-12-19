import { useCallback } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { useLastPageFallback, usePagination } from "./usePagination";
import {
  URL_SEARCH_DELAY_MS,
  useFilterChangeEffect,
  useUrlDateRange,
  useUrlFlag,
  useUrlSearch,
  useUrlSort,
  useUrlState,
} from "./urlState";

/** Ro'yxat holati URL'da (ega 2026-12-19): filtr, qidiruv, saralash, sahifa — «Orqaga» da joyida. */
const STATUSES = ["active", "paused"] as const;

const List = () => {
  const [status, setStatus] = useUrlState<"" | (typeof STATUSES)[number]>("status", "", { allowed: STATUSES, resets: ["page"] });
  const [region, setRegion] = useUrlState("region", "");
  const [period, setPeriod] = useUrlState<"" | "week">("period", "week", { allowed: ["", "week"] });
  const [unset, setUnset] = useUrlFlag("unset");
  const [sort, setSort] = useUrlSort("sort", { key: "date", direction: "desc" }, ["date", "amount"]);
  const search = useUrlSearch({ resets: ["page"] });
  const { page, setPage } = usePagination({ key: "orders", defaultLimit: 10 });
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <div>
      <output data-testid="url">{`${location.pathname}${location.search}`}</output>
      <output data-testid="state">{JSON.stringify(location.state)}</output>
      <output data-testid="type">{useNavigationType()}</output>
      <output data-testid="values">{JSON.stringify({ status, region, period, unset, sort, page, search: search.value })}</output>
      <input aria-label="qidiruv" value={search.text} onChange={(event) => search.setText(event.target.value)} />
      <button type="button" onClick={() => setStatus("active")}>faol</button>
      <button type="button" onClick={() => { setRegion("5"); setPeriod(""); setUnset(true); setPage(1); }}>birga</button>
      <button type="button" onClick={() => setPage(4)}>4-sahifa</button>
      <button type="button" onClick={() => setSort({ key: "amount", direction: "asc" })}>summa</button>
      <button type="button" onClick={() => setSort(null)}>saralashsiz</button>
      <button type="button" onClick={() => search.commit("")}>tozalash</button>
      <button type="button" onClick={() => navigate("/boshqa")}>ketish</button>
      <button type="button" onClick={() => navigate(-1)}>orqaga</button>
    </div>
  );
};

const setup = (entry: string | { pathname: string; search?: string; state?: unknown } = "/royxat") =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <List />
    </MemoryRouter>,
  );
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const url = () => screen.getByTestId("url").textContent;
const values = () => JSON.parse(screen.getByTestId("values").textContent ?? "{}");
const field = () => screen.getByLabelText<HTMLInputElement>("qidiruv");
const type = (value: string) => fireEvent.change(field(), { target: { value } });

describe("useUrlState", () => {
  it("⭐ bitta bosishdagi bir nechta yozuv bir-birini o'chirmaydi", () => {
    setup("/royxat?page=3");
    press("birga");
    expect(values()).toMatchObject({ region: "5", period: "", unset: true, page: 1 });
  });

  it("⭐ yozish — `replace`, `location.state` saqlanadi, sukut qiymat URL'da turmaydi", () => {
    setup({ pathname: "/royxat", state: { from: "x" } });
    press("faol");
    expect(url()).toBe("/royxat?status=active");
    expect(screen.getByTestId("type")).toHaveTextContent("REPLACE");
    expect(screen.getByTestId("state")).toHaveTextContent('{"from":"x"}');
  });

  it("filtr almashsa sahifa 1 ga qaytadi; o'sha qiymat qayta bosilsa sahifa joyida", () => {
    setup("/royxat?page=3");
    press("faol");
    expect(values().page).toBe(1);
    press("4-sahifa");
    press("faol");
    expect(values().page).toBe(4);
  });

  it("URL'dagi noma'lum qiymat — sukut", () => {
    setup("/royxat?status=xato&period=oy&sort=parol.desc&unset=ha");
    expect(values()).toMatchObject({ status: "", period: "week", unset: false, sort: { key: "date", direction: "desc" } });
  });

  it("saralash: yo'nalish, saralashsiz holat va sukut", () => {
    setup();
    press("summa");
    expect(url()).toBe("/royxat?sort=amount.asc");
    press("saralashsiz");
    expect(values().sort).toBeNull();
  });
});

describe("useUrlSearch", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const wait = (ms = URL_SEARCH_DELAY_MS) => act(() => vi.advanceTimersByTime(ms));

  it("⭐ maydon darhol, URL — yozish to'xtagach bir marta", () => {
    setup("/royxat?page=3");
    type("al");
    wait(URL_SEARCH_DELAY_MS - 50);
    type("ali ");
    expect(field().value).toBe("ali ");
    expect(url()).toBe("/royxat?page=3");
    wait();
    expect(url()).toBe("/royxat?search=ali");
    expect(field().value).toBe("ali ");
  });

  it("URL'dagi qidiruv maydonda turadi; «Tozalash» darhol va kutilayotgan yozuvni bekor qiladi", () => {
    setup("/royxat?search=vali");
    expect(field().value).toBe("vali");
    type("valijon");
    press("tozalash");
    wait();
    expect(url()).toBe("/royxat");
    expect(field().value).toBe("");
  });

  it("⭐ «Orqaga» — maydon o'sha yozuvdagi matnga qaytadi", () => {
    setup("/royxat?search=vali");
    press("ketish");
    expect(field().value).toBe("");
    press("orqaga");
    expect(field().value).toBe("vali");
  });

  it("⭐ sahifadan chiqib ketilgach kechikkan yozuv yangi sahifaga tegmaydi", () => {
    const { unmount } = setup();
    type("ali");
    unmount();
    expect(() => wait()).not.toThrow();
  });
});

describe("useFilterChangeEffect", () => {
  const FilteredList = ({ rows = 100 }: { rows?: number }) => {
    const [status, setStatus] = useUrlState("status", "");
    const { page, limit, setPage } = usePagination({ key: "orders", defaultLimit: 10 });
    const navigate = useNavigate();
    const location = useLocation();
    useFilterChangeEffect(status, useCallback(() => setPage(1), [setPage]));
    const items = Array.from({ length: Math.max(0, Math.min(limit, rows - (page - 1) * limit)) });
    useLastPageFallback({ data: { items, total: rows }, page, limit, setPage });
    return (
      <div>
        <output data-testid="url">{`${location.pathname}${location.search}`}</output>
        <button type="button" onClick={() => setStatus("sold")}>sotilgan</button>
        <button type="button" onClick={() => navigate("/royxat")}>toza ro'yxat</button>
        <button type="button" onClick={() => navigate(-1)}>orqaga</button>
      </div>
    );
  };
  const open = (entry: string, rows?: number) =>
    render(
      <MemoryRouter initialEntries={[entry]}>
        <FilteredList rows={rows} />
      </MemoryRouter>,
    );

  it("⭐ filtr o'zgarsa 1-sahifa; sahifa ochilganda ham, «Orqaga» da ham URL'dagi sahifa qoladi", () => {
    open("/royxat?status=new&page=3");
    expect(url()).toBe("/royxat?status=new&page=3");
    press("toza ro'yxat");
    expect(url()).toBe("/royxat");
    press("orqaga");
    expect(url()).toBe("/royxat?status=new&page=3");
    press("sotilgan");
    expect(url()).toBe("/royxat?status=sold&page=1");
  });

  it("ro'yxat qisqarib sahifa bo'sh qolsa — oxirgi mavjud sahifa", () => {
    open("/royxat?page=5", 22);
    expect(url()).toBe("/royxat?page=3");
  });
});

describe("useUrlDateRange", () => {
  const LAST_WEEK = { from: "2026-12-13", to: "2026-12-19" };
  const Range = ({ fallback }: { fallback?: { from: string; to: string } }) => {
    const [range, setRange] = useUrlDateRange(fallback, { resets: ["page"] });
    return (
      <>
        <output data-testid="range">{`${range.from}|${range.to}`}</output>
        <output data-testid="url">{useLocation().search}</output>
        <button onClick={() => setRange({ from: "2026-11-01", to: "2026-11-30" })}>noyabr</button>
        <button onClick={() => setRange({ from: "", to: "" })}>barchasi</button>
        <button onClick={() => setRange(LAST_WEEK)}>hafta</button>
      </>
    );
  };
  const open = (search: string, fallback?: { from: string; to: string }) =>
    render(
      <MemoryRouter initialEntries={[`/list${search}`]}>
        <Range fallback={fallback} />
      </MemoryRouter>,
    );
  const shown = () => [screen.getByTestId("range").textContent, screen.getByTestId("url").textContent];

  it("sukut davr URL'da turmaydi; tanlangan davr yoziladi va sahifa 1 ga qaytadi", () => {
    open("?page=3", LAST_WEEK);
    expect(shown()).toEqual(["2026-12-13|2026-12-19", "?page=3"]);
    fireEvent.click(screen.getByText("noyabr"));
    expect(shown()).toEqual(["2026-11-01|2026-11-30", "?from=2026-11-01&to=2026-11-30"]);
    fireEvent.click(screen.getByText("hafta"));
    expect(shown()).toEqual(["2026-12-13|2026-12-19", ""]);
  });

  it("sukut davr bor joyda «Barchasi» ham eslab qolinadi; sukutsiz — URL toza", () => {
    const { unmount } = open("", LAST_WEEK);
    fireEvent.click(screen.getByText("barchasi"));
    expect(shown()).toEqual(["|", "?from="]);
    unmount();
    open("?from=2026-11-01&to=2026-11-30");
    fireEvent.click(screen.getByText("barchasi"));
    expect(shown()).toEqual(["|", ""]);
  });

  it("buzuq sana — sukut davr", () => {
    open("?from=2026-99-99&to=2026-11-30", LAST_WEEK);
    expect(shown()[0]).toBe("2026-12-13|2026-12-19");
  });
});

describe("usePagination — tez-tez bosilgan «Keyingi sahifa»", () => {
  const List = () => {
    const { page, setPage } = usePagination({ key: "orders", defaultLimit: 10 });
    return (
      <>
        <output data-testid="page">{page}</output>
        <output data-testid="url">{useLocation().search}</output>
        <button onClick={() => setPage(page + 1)}>keyingi</button>
      </>
    );
  };

  it("⭐ manzil hali chizilmagan bo'lsa ham har bosish hisobga olinadi", async () => {
    render(
      <MemoryRouter initialEntries={["/orders?status=new"]}>
        <List />
      </MemoryRouter>,
    );
    // `act` siz — brauzerdagidek: bosishlar orasida faqat shoshilinch yangilanish chiziladi, manzilniki hali yo'q.
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    env.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      for (let step = 0; step < 4; step += 1) {
        screen.getByText("keyingi").click();
        await Promise.resolve();
      }
      expect(screen.getByTestId("page")).toHaveTextContent("5");
      expect(screen.getByTestId("url")).toHaveTextContent("?status=new");
      await waitFor(() => expect(screen.getByTestId("url")).toHaveTextContent("?status=new&page=5"));
      expect(screen.getByTestId("page")).toHaveTextContent("5");
    } finally {
      env.IS_REACT_ACT_ENVIRONMENT = true;
    }
  });
});
