import { Suspense, useEffect, useState, type ReactElement } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserRouter, Link, Route, Routes, useNavigate } from "react-router-dom";
import { lazy } from "./lazy";
import { useDebounce } from "./useDebounce";
import { usePagination } from "./usePagination";
import { useQueryParams } from "./useQueryParams";
import { useIsLeavingPage, useSearchParams } from "./useSearchParams";

/**
 * Sekin internet: menyu bosildi, yangi bo'lim fayli hali kelmadi — eski sahifa ekranda. Shu payt eski sahifaning
 * kechikkan URL yozuvi (qidiruv, sahifalash, server javobidan keyingi tuzatish) o'tishni bekor qilmasin.
 */
const DELAY = 400;

const SearchField = ({ write }: { write: (value: string) => void }) => {
  const [text, setText] = useState("");
  const writeLater = useDebounce(write, DELAY);
  return (
    <input
      aria-label="qidiruv"
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        writeLater(event.target.value);
      }}
    />
  );
};

const QueryParamsList = () => {
  const { setMultipleParams } = useQueryParams();
  return <SearchField write={(search) => setMultipleParams({ search, page: "1" })} />;
};
const PaginationList = () => {
  const { setPage } = usePagination({ key: "orders", defaultLimit: 10 });
  return <SearchField write={(page) => setPage(Number(page))} />;
};
const SearchParamsList = () => {
  const [, setSearchParams] = useSearchParams();
  return (
    <SearchField
      write={(search) =>
        setSearchParams((prev) => new URLSearchParams([...prev, ["search", search]]), { replace: true })
      }
    />
  );
};
/** `?q=` ni `navigate` bilan o'zi yozadigan sahifa (pochta tafsiloti). */
const NavigateList = () => {
  const navigate = useNavigate();
  const isLeavingPage = useIsLeavingPage();
  return (
    <SearchField
      write={(q) => {
        if (!isLeavingPage()) void navigate({ pathname: "/orders", search: `?status=waiting&q=${q}` }, { replace: true });
      }}
    />
  );
};
/** Server javobi kelgach effektda yoziladi (masalan «oxirgi sahifaga qaytish»). */
const ResponseList = () => {
  const [, setSearchParams] = useSearchParams();
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLoaded(true), DELAY);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (loaded) setSearchParams({ page: "7" }, { replace: true });
  }, [loaded, setSearchParams]);
  return <p>{loaded ? "javob keldi" : "kutilmoqda"}</p>;
};

const deferredPage = () => {
  let resolve!: () => void;
  const promise = new Promise<{ default: () => ReactElement }>((done) => {
    resolve = () => done({ default: () => <p>Pochtalar sahifasi</p> });
  });
  return { Page: lazy(() => promise), resolve };
};

const url = () => `${window.location.pathname}${window.location.search}`;
const wait = (ms = DELAY) => act(() => vi.advanceTimersByTime(ms));
const type = (value: string) => fireEvent.change(screen.getByLabelText("qidiruv"), { target: { value } });

const setup = (List: () => ReactElement) => {
  const mails = deferredPage();
  render(
    <BrowserRouter>
      <Link to="/mails">Pochtalar</Link>
      <Suspense fallback={<p>fallback</p>}>
        <Routes>
          <Route path="/orders" element={<List />} />
          <Route path="/mails" element={<mails.Page />} />
        </Routes>
      </Suspense>
    </BrowserRouter>,
  );
  return mails;
};

beforeEach(() => {
  window.history.replaceState(null, "", "/orders?status=waiting");
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

describe.each([
  ["useQueryParams", QueryParamsList, "search=7"],
  ["usePagination", PaginationList, "page=7"],
  ["useSearchParams", SearchParamsList, "search=7"],
  ["navigate + useIsLeavingPage", NavigateList, "q=7"],
])("%s", (_name, List, written) => {
  it("⭐ boshqa bo'lim kutilayotganda kechikkan yozuv o'tishni bekor qilmaydi", async () => {
    const mails = setup(List);
    type("7");
    wait(DELAY - 100);
    fireEvent.click(screen.getByRole("link", { name: "Pochtalar" }));
    expect(screen.getByLabelText("qidiruv")).toBeInTheDocument(); // eski sahifa hali ekranda
    expect(url()).toBe("/mails");

    wait();
    expect(url()).toBe("/mails");
    await act(async () => mails.resolve());
    expect(screen.getByText("Pochtalar sahifasi")).toBeInTheDocument();
    expect(url()).toBe("/mails");
  });

  it("sahifada qolinsa — yozuv avvalgidek ishlaydi", () => {
    setup(List);
    type("7");
    wait();
    expect(url()).toContain("/orders?status=waiting");
    expect(url()).toContain(written);
  });

  it("o'tishdan qaytilsa («Orqaga») — sahifa yana yozadi", () => {
    setup(List);
    fireEvent.click(screen.getByRole("link", { name: "Pochtalar" }));
    expect(url()).toBe("/mails");
    act(() => {
      window.history.replaceState(null, "", "/orders?status=waiting");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    type("7");
    wait();
    expect(url()).toContain(written);
  });
});

describe("server javobidan keyingi yozuv", () => {
  it("⭐ boshqa bo'lim kutilayotganda kelgan javob o'tishni bekor qilmaydi", async () => {
    const mails = setup(ResponseList);
    fireEvent.click(screen.getByRole("link", { name: "Pochtalar" }));
    wait();
    expect(screen.getByText("javob keldi")).toBeInTheDocument();
    expect(url()).toBe("/mails");
    await act(async () => mails.resolve());
    expect(screen.getByText("Pochtalar sahifasi")).toBeInTheDocument();
  });

  it("sahifada qolinsa — yoziladi", () => {
    setup(ResponseList);
    wait();
    expect(url()).toBe("/orders?page=7");
  });
});
