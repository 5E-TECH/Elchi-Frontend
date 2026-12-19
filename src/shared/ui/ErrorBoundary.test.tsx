import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/test-utils";
import { ChunkLoadError } from "../lib/chunkError";
import ErrorBoundary from "./ErrorBoundary";

const Thrower = ({ error }: { error: Error }) => {
  throw error;
};

const chunkError = () => new TypeError("Failed to fetch dynamically imported module: https://admin.example/assets/orders-1a2b.js");

describe("ErrorBoundary — bo'lim fayli yuklanmadi (G6F68ti6, 6-band)", () => {
  const reload = vi.fn();
  const replace = vi.fn();

  beforeEach(() => {
    window.sessionStorage.clear();
    reload.mockReset();
    replace.mockReset();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload, replace } as Location);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  const renderBoundary = (error: Error) =>
    renderWithProviders(
      <ErrorBoundary>
        <Thrower error={error} />
      </ErrorBoundary>,
    );

  it("fayl serverda yo'q (yangi versiya) — «Ilova xatosi» ga o'tmaydi, sahifa bir marta qayta yuklanadi", () => {
    renderBoundary(new ChunkLoadError("/assets/orders-1a2b.js", { missing: true }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it("yangi versiya, yaqinda qayta yuklangan — halqa yo'q: shu joyda xato, «Qayta urinish» qayta yuklaydi", () => {
    window.sessionStorage.setItem("elchi:chunk-reload-at", String(Date.now()));
    renderBoundary(new ChunkLoadError("/assets/orders-1a2b.js", { missing: true }));
    expect(reload).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    act(() => screen.getByRole("button", { name: "Qayta urinish" }).click());
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("⭐ sekin internet (onlayn, fayl kelmadi) — sahifa QAYTA YUKLANMAYDI, «Bo'lim yuklanmadi» shu joyda", () => {
    renderBoundary(new ChunkLoadError("/assets/orders-1a2b.js"));
    expect(screen.getByText("Bo'lim yuklanmadi")).toBeInTheDocument();
    act(() => screen.getByRole("button", { name: "Qayta urinish" }).click());
    expect(reload).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem("elchi_runtime_error")).toBeNull();
  });

  it("brauzer importni rad etib eslab qolgan — o'zi qayta yuklanmaydi, faqat «Qayta urinish» bosilganda", () => {
    renderBoundary(chunkError());
    expect(screen.getByText("Bo'lim yuklanmadi")).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    act(() => screen.getByRole("button", { name: "Qayta urinish" }).click());
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("oflayn — «Internet aloqasi yo'q», /runtime-error yo'q; aloqa qaytgach shu joyda qayta chiziladi", () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const broken = { current: true };
    const Section = () => {
      if (broken.current) throw new ChunkLoadError("/assets/orders-1a2b.js");
      return <p>Bo'lim ochildi</p>;
    };
    renderWithProviders(
      <ErrorBoundary>
        <Section />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Internet aloqasi yo'q")).toBeInTheDocument();

    onLine.mockReturnValue(true);
    broken.current = false;
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByText("Bo'lim ochildi")).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("oddiy kod xatosi — avvalgidek /runtime-error", () => {
    renderWithProviders(
      <ErrorBoundary>
        <Thrower error={new TypeError("Cannot read properties of undefined")} />
      </ErrorBoundary>,
    );
    expect(replace).toHaveBeenCalledWith("/runtime-error");
    expect(reload).not.toHaveBeenCalled();
  });
});

/**
 * QKCeGZ3N — joyida ko'rsatish (`fallbackRender`): shell kontent zonasi va dashboard bo'limlari. Xato saqlanadi
 * (kod, takror hisobi), lekin `/runtime-error` ga ham, to'liq qayta yuklash ham yo'q; «Qayta urinish» — qayta chizish.
 */
describe("ErrorBoundary — joyida ko'rsatish (QKCeGZ3N)", () => {
  const reload = vi.fn();
  const replace = vi.fn();
  const shouldThrow = { current: true };
  const Flaky = () => {
    if (shouldThrow.current) throw new TypeError("r.forEach is not a function");
    return <p>Sahifa tiklandi</p>;
  };
  const Fallback = ({ code, retry }: { code: string; retry: () => void }) => (
    <div role="alert">
      <span>{code}</span>
      <button type="button" onClick={retry}>
        Qayta urinish
      </button>
    </div>
  );

  beforeEach(() => {
    window.sessionStorage.clear();
    shouldThrow.current = true;
    reload.mockReset();
    replace.mockReset();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload, replace } as Location);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it("⭐ xato joyida chiziladi (null emas), /runtime-error ga o'tilmaydi va qayta yuklanmaydi; yozuv saqlanadi", () => {
    renderWithProviders(
      <ErrorBoundary fallbackRender={({ error, reset }) => <Fallback code={`#${error.retryCount}`} retry={reset} />}>
        <Flaky />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("#1");
    expect(replace).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(JSON.parse(window.sessionStorage.getItem("elchi_runtime_error") ?? "{}")).toMatchObject({
      message: "r.forEach is not a function",
      retryCount: 1,
    });
    // Prod'da ham konsolda (4-band).
    expect(console.error).toHaveBeenCalledWith("ErrorBoundary xatoligi:", expect.any(TypeError), expect.anything());
  });

  it("«Qayta urinish» bolalarni qayta chizadi; yana yiqilsa takror hisobi oshadi", () => {
    renderWithProviders(
      <ErrorBoundary fallbackRender={({ error, reset }) => <Fallback code={`#${error.retryCount}`} retry={reset} />}>
        <Flaky />
      </ErrorBoundary>,
    );

    act(() => screen.getByRole("button", { name: "Qayta urinish" }).click());
    expect(screen.getByRole("alert")).toHaveTextContent("#2");

    shouldThrow.current = false;
    act(() => screen.getByRole("button", { name: "Qayta urinish" }).click());
    expect(screen.getByText("Sahifa tiklandi")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("`record={false}` (bo'lim) — yozuv saqlanmaydi, sahifa xatosining takror hisobiga qo'shilmaydi", () => {
    renderWithProviders(
      <ErrorBoundary record={false} fallbackRender={({ reset }) => <Fallback code="bo'lim" retry={reset} />}>
        <Flaky />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("bo'lim");
    expect(window.sessionStorage.getItem("elchi_runtime_error")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it("`resetKey` o'zgarsa (boshqa bo'limga o'tildi) — chegara tozalanadi", () => {
    const view = renderWithProviders(
      <ErrorBoundary resetKey="/orders" fallbackRender={({ reset }) => <Fallback code="x" retry={reset} />}>
        <Flaky />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();

    shouldThrow.current = false;
    view.rerender(
      <ErrorBoundary resetKey="/mails" fallbackRender={({ reset }) => <Fallback code="x" retry={reset} />}>
        <Flaky />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Sahifa tiklandi")).toBeInTheDocument();
  });
});
