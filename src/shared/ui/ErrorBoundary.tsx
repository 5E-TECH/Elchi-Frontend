import { Component, type ErrorInfo, type ReactNode } from "react";
import {
  canRetryChunkInPlace,
  isBrowserOffline,
  isChunkLoadError,
  isMissingChunkError,
  reloadForNewVersion,
} from "../lib/chunkError";
import { reportClientError } from "../lib/clientErrorReport";
import { allowLazyRetry } from "../lib/lazy";
import { ChunkErrorState } from "./ChunkErrorState";
import {
  getCurrentAppPath,
  getRuntimeError,
  RUNTIME_ERROR_PATH,
  saveRuntimeError,
  type RuntimeErrorPayload,
} from "../lib/runtimeError";

/** `fallbackRender` ga beriladi: saqlangan xato yozuvi (kod, takror hisobi) va chegarani tozalab qayta chizish. */
export type ErrorBoundaryFallbackProps = { error: RuntimeErrorPayload; reset: () => void };

interface ErrorBoundaryProps {
  children: ReactNode;
  /**
   * Zaxira ko'rinish — faqat xato sahifasida (403 · 404 · 500 · ilova xatosi) beriladi (`routes.tsx` → `AppRouter`):
   * o'sha sahifaning shell'siz (butun ekran) nusxasi. Shell (yon menyu, yuqori panel) yoki sahifaning o'zi
   * yiqilsa, foydalanuvchi bo'sh ekran o'rniga shu sahifani ko'radi; xato saqlanmaydi va `/runtime-error` ga
   * o'tilmaydi (ilova xatosi sahifasida asl xato yozuvi va «Qayta urinish» manzili o'zgarmay qoladi).
   * Berilmasa — odatdagi yo'l: xato saqlanadi va `/runtime-error` ga to'liq qayta yuklash bilan o'tiladi.
   */
  fallback?: ReactNode;
  /**
   * O'zgarsa (masalan yo'l), xato holati tozalanadi va bolalar qayta chiziladi — zaxira sahifadan boshqa bo'limga
   * o'tilganda chegara o'sha holatda qotib qolmaydi.
   */
  resetKey?: string;
  /**
   * QKCeGZ3N — joyida ko'rsatish: xato yozuvi saqlanadi (kod, takror hisobi — `/runtime-error` dagidek), lekin
   * boshqa sahifaga ham, to'liq qayta yuklash ham YO'Q — chegara o'rnida shu chiziladi. Shell kontent zonasi
   * (`dashboardLayout.tsx` — yon menyu, yuqori panel va ochiq formalar joyida qoladi) va dashboard bo'limlari
   * (`SectionErrorBoundary`). `reset` — bolalarni qayta chizish («Qayta urinish»).
   */
  fallbackRender?: (props: ErrorBoundaryFallbackProps) => ReactNode;
  /**
   * Xato yozuvini saqlash (`sessionStorage`, kod va takror hisobi uchun). Sukut — ha; bo'lim chegarasi
   * (`SectionErrorBoundary`) saqlamaydi — bitta karta xatosi sahifa xatosining takror hisobiga qo'shilmasin.
   */
  record?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  /** Bo'lim fayli yuklanmadi — shu joyda «Bo'lim yuklanmadi» (`offline` — «Internet aloqasi yo'q») va qayta urinish. */
  chunk?: { offline: boolean; retryInPlace: boolean } | null;
  /** Bo'lim fayli serverda yo'q (yangi versiya) — sahifa qayta yuklanmoqda (bo'sh ekran bir lahza). */
  reloading?: boolean;
  resetKey?: string;
  /** `fallbackRender` rejimida — saqlangan xato yozuvi. */
  inlineError?: RuntimeErrorPayload;
}

/**
 * Ilova xato chegarasi. Turadigan joylari: `App.tsx` (provayderlar atrofida, global), `routes.tsx` → `AppRouter`
 * (route'lar atrofida, `fallback` + `resetKey` bilan — xato sahifasida shell yiqilsa shell'siz nusxa), shell kontent
 * zonasi (`dashboardLayout.tsx`, `fallbackRender` — sahifa yiqilsa menyu joyida, QKCeGZ3N) va dashboard bo'limlari
 * (`SectionErrorBoundary`).
 */
class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    resetKey: this.props.resetKey,
  };

  public static getDerivedStateFromError(error: unknown): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      chunk: isChunkLoadError(error)
        ? { offline: isBrowserOffline(), retryInPlace: canRetryChunkInPlace(error) }
        : null,
      reloading: false,
    };
  }

  public static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): Partial<ErrorBoundaryState> | null {
    return props.resetKey === state.resetKey
      ? null
      : { hasError: false, chunk: null, reloading: false, inlineError: undefined, resetKey: props.resetKey };
  }

  /** «Qayta urinish» (`fallbackRender`): bolalar qayta chiziladi; yana yiqilsa takror hisobi oshadi. */
  private reset = () => {
    // Brauzer rad etilgan importni eslab qolgan yoki fayl serverda yo'q — qayta chizish yordam bermaydi.
    if (this.state.chunk && !this.state.chunk.retryInPlace) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, chunk: null, reloading: false, inlineError: undefined });
  };

  /** Bitta karta / grafik chegarasi (`SectionErrorBoundary`). */
  private isSection = () => this.props.record === false && this.props.fallbackRender !== undefined;

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // QKCeGZ3N (4-band): prod'da ham konsolda — foydalanuvchi xato kodini aytganda tashxis uchun.
    console.error("ErrorBoundary xatoligi:", error, errorInfo);

    // Bo'lim fayli yuklanmadi — kod xatosi emas: «Ilova xatosi» yozilmaydi va `/runtime-error` ga o'tilmaydi. Yangi
    // versiya chiqqan bo'lsa (fayl serverda yo'q) sahifa bir marta qayta yuklanadi; internet sekin yoki uzilgan bo'lsa —
    // shu joyda «Qayta urinish» (G6F68ti6, 6-band; sekin internet, 6-qadam).
    const chunkFailed = isChunkLoadError(error);
    if (chunkFailed) {
      allowLazyRetry();
      if (isMissingChunkError(error) && reloadForNewVersion()) {
        this.setState({ reloading: true });
        return;
      }
      // Bo'lim chegarasi (dashboard kartasi) o'z ko'rinishini chizadi — pastda; qolganlari — `ChunkErrorState`.
      if (!this.isSection()) return;
    }

    const payload: RuntimeErrorPayload = {
      message: error.message,
      stack: error.stack,
      componentStack: errorInfo.componentStack,
      sourcePath: getCurrentAppPath(),
      occurredAt: new Date().toISOString(),
    };
    const record = this.props.record !== false;
    // QKCeGZ3N (4-band): backend jurnaliga (jim, bir kod — sessiyada bir marta) — shell yiqilgani ham.
    if (!chunkFailed) reportClientError(payload, !this.props.fallbackRender ? "app" : record ? "page" : "section");

    // Xato sahifasining o'zida yiqildi — zaxira (shell'siz nusxa) chiziladi, boshqa joyga o'tilmaydi.
    if (this.props.fallback !== undefined && !this.props.fallbackRender) return;

    if (record) {
      try {
        saveRuntimeError(payload);
      } catch {
        // Ignore storage failures and still try to navigate to the runtime error page.
      }
    }

    // Joyida ko'rsatish (QKCeGZ3N): shell va boshqa bo'limlar joyida, to'liq qayta yuklash yo'q.
    if (this.props.fallbackRender) {
      const saved = record ? getRuntimeError() : null;
      this.setState({ inlineError: saved && saved.sourcePath === payload.sourcePath ? saved : payload });
      return;
    }

    if (typeof window !== "undefined" && window.location.pathname !== RUNTIME_ERROR_PATH) {
      window.location.replace(RUNTIME_ERROR_PATH);
    }
  }

  public render() {
    if (this.state.hasError) {
      if (this.state.reloading) return null;
      if (this.state.chunk && !this.isSection()) {
        return <ChunkErrorState offline={this.state.chunk.offline} onRetry={this.reset} />;
      }
      if (this.props.fallbackRender) {
        // Yozuv `componentDidCatch` da (commit bosqichi) saqlanadi va shu zahoti qayta chiziladi — bo'yashdan oldin,
        // shuning uchun oraliq `null` ko'rinmaydi (takroriy xatoda «Qayta urinish» chaqnab qolmasin).
        return this.state.inlineError
          ? this.props.fallbackRender({ error: this.state.inlineError, reset: this.reset })
          : null;
      }
      return this.props.fallback ?? null;
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
