import { act, render, screen } from "@testing-library/react";
import { Suspense, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ErrorBoundary from "../ui/ErrorBoundary";
import LazyOverlay from "../ui/LazyOverlay";
import { Button } from "../ui/primitives";
import { renderWithProviders } from "../../test/test-utils";
import { ChunkLoadError } from "./chunkError";
import { lazy } from "./lazy";

const Page = ({ name }: { name: string }) => <p>Sahifa {name}</p>;
const flush = () => act(async () => void (await Promise.resolve()));

describe("lazy — yiqilgan bo'lim qayta yuklanadi", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it("oddiy holat: props uzatiladi, import bir marta", async () => {
    const load = vi.fn(async () => ({ default: Page }));
    const LazyPage = lazy(load);
    const view = render(<Suspense fallback="…"><LazyPage name="A" /></Suspense>);
    expect(await screen.findByText("Sahifa A")).toBeInTheDocument();
    view.unmount();
    render(<Suspense fallback="…"><LazyPage name="B" /></Suspense>);
    expect(await screen.findByText("Sahifa B")).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("⭐ xato chegaraga yetadi (cheksiz yuklanish yo'q), «Qayta urinish» importni yangidan boshlaydi", async () => {
    const load = vi
      .fn<() => Promise<{ default: typeof Page }>>()
      .mockRejectedValueOnce(new ChunkLoadError("/assets/a.js"))
      .mockResolvedValue({ default: Page });
    const LazyPage = lazy(load);
    renderWithProviders(
      <ErrorBoundary>
        <Suspense fallback="…"><LazyPage name="A" /></Suspense>
      </ErrorBoundary>,
    );
    expect(await screen.findByText("Bo'lim yuklanmadi")).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
    await flush();
    expect(load).toHaveBeenCalledTimes(1);

    act(() => screen.getByRole("button", { name: "Qayta urinish" }).click());
    expect(await screen.findByText("Sahifa A")).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe("LazyOverlay — oyna kodi yuklanmasa sahifa joyida", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("⭐ ochiq oyna yiqildi: forma saqlanadi, xabar chiqadi, tugma yana bosilsa oyna yuklanadi", async () => {
    const load = vi
      .fn<() => Promise<{ default: typeof Page }>>()
      .mockRejectedValueOnce(new ChunkLoadError("/assets/dialog.js"))
      .mockResolvedValue({ default: Page });
    const LazyDialog = lazy(load);
    const FormPage = () => {
      const [open, setOpen] = useState(false);
      return (
        <>
          <input aria-label="Izoh" />
          <Button onClick={() => setOpen(true)}>Ochish {open ? "(ochiq)" : "(yopiq)"}</Button>
          {open ? <LazyOverlay onFail={() => setOpen(false)}><LazyDialog name="oyna" /></LazyOverlay> : null}
        </>
      );
    };
    renderWithProviders(<FormPage />);
    const input = screen.getByLabelText<HTMLInputElement>("Izoh");
    input.value = "yozilgan matn";
    act(() => screen.getByRole("button", { name: /Ochish/ }).click());

    expect(await screen.findByText("Oyna ochilmadi")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ochish (yopiq)" })).toBeInTheDocument();

    act(() => screen.getByRole("button", { name: /Ochish/ }).click());
    expect(await screen.findByText("Sahifa oyna")).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("Izoh")).toBe(input);
    expect(input.value).toBe("yozilgan matn");
  });

  it("doim o'rnatilgan oyna (`open`): yopilib qayta ochilganda yangidan yuklanadi", async () => {
    const load = vi
      .fn<() => Promise<{ default: typeof Page }>>()
      .mockRejectedValueOnce(new ChunkLoadError("/assets/dialog.js"))
      .mockResolvedValue({ default: Page });
    const LazyDialog = lazy(load);
    const DialogPage = () => {
      const [open, setOpen] = useState(true);
      return (
        <>
          <Button onClick={() => setOpen(true)}>{open ? "ochiq" : "yopiq"}</Button>
          <LazyOverlay open={open} onFail={() => setOpen(false)}><LazyDialog name="oyna" /></LazyOverlay>
        </>
      );
    };
    renderWithProviders(<DialogPage />);
    const button = await screen.findByRole("button", { name: "yopiq" });
    expect(screen.queryByText("Sahifa oyna")).toBeNull();
    act(() => button.click());
    expect(await screen.findByText("Sahifa oyna")).toBeInTheDocument();
  });

  it("yopiq oyna fonda yiqildi — xabar yo'q", async () => {
    const LazyDialog = lazy<typeof Page>(() => Promise.reject(new ChunkLoadError("/assets/dialog.js")));
    const onFail = vi.fn();
    renderWithProviders(<LazyOverlay open={false} onFail={onFail}><LazyDialog name="oyna" /></LazyOverlay>);
    await flush();
    await flush();
    expect(onFail).not.toHaveBeenCalled();
    expect(screen.queryByText("Oyna ochilmadi")).toBeNull();
  });

  it("`retryEveryMs` — xabarsiz o'zi qayta urinadi", async () => {
    vi.useFakeTimers();
    const load = vi
      .fn<() => Promise<{ default: typeof Page }>>()
      .mockRejectedValueOnce(new ChunkLoadError("/assets/dialog.js"))
      .mockResolvedValue({ default: Page });
    const LazyDialog = lazy(load);
    renderWithProviders(<LazyOverlay retryEveryMs={1_000}><LazyDialog name="oyna" /></LazyOverlay>);
    await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
    expect(screen.queryByText("Sahifa oyna")).toBeNull();
    expect(screen.queryByText("Oyna ochilmadi")).toBeNull();
    await act(async () => void (await vi.advanceTimersByTimeAsync(1_000)));
    expect(screen.getByText("Sahifa oyna")).toBeInTheDocument();
  });

  it("oddiy kod xatosi yuqoridagi chegaraga uzatiladi", async () => {
    const Broken = () => {
      throw new TypeError("kod xatosi");
    };
    renderWithProviders(
      <ErrorBoundary record={false} fallbackRender={({ error }) => <p>chegara: {error.message}</p>}>
        <LazyOverlay><Broken /></LazyOverlay>
      </ErrorBoundary>,
    );
    expect(await screen.findByText("chegara: kod xatosi")).toBeInTheDocument();
  });
});
