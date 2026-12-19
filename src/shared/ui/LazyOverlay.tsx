import { Component, Suspense, type ReactNode } from "react";
import i18n from "../../i18n";
import { isChunkLoadError, isMissingChunkError } from "../lib/chunkError";
import { allowLazyRetry } from "../lib/lazy";
import { notify } from "../lib/notify";

type LazyOverlayProps = {
  children: ReactNode;
  /** Oyna foydalanuvchiga ochiqmi (sukut — ha). Yopiq holatda yuklanmasa — jim; qayta ochilganda yana uriniladi. */
  open?: boolean;
  /** Oyna kodi yuklanmadi — ochiq holatni yopish (foydalanuvchi tugmani yana bosa olsin). */
  onFail?: () => void;
  /** Xabarsiz, shu oraliqda o'zi qayta uriniladi — foydalanuvchi o'zi ochmaydigan oynalar uchun. */
  retryEveryMs?: number;
};

type LazyOverlayState = { failed: { error: unknown } | null; open: boolean };

/**
 * SAHIFA USTIDA OCHILADIGAN LAZY OYNA (dialog, kamera) uchun `Suspense` + himoya (sekin internet, 6-qadam): oyna kodi
 * yuklanmasa sahifa JOYIDA qoladi — kiritilgan forma, filtr va tanlovlar yo'qolmaydi, faqat «Oyna ochilmadi» xabari
 * chiqadi. Busiz xato sahifaning xato chegarasigacha ko'tarilib, butun kontent (yoki ilova) almashardi.
 * Boshqa (kod) xatolari avvalgidek yuqoridagi chegaraga uzatiladi.
 */
class LazyOverlay extends Component<LazyOverlayProps, LazyOverlayState> {
  public state: LazyOverlayState = { failed: null, open: this.props.open ?? true };
  private timer: number | undefined;

  public static getDerivedStateFromError(error: unknown): Partial<LazyOverlayState> {
    return { failed: { error } };
  }

  public static getDerivedStateFromProps(
    props: LazyOverlayProps,
    state: LazyOverlayState,
  ): Partial<LazyOverlayState> | null {
    const open = props.open ?? true;
    if (open === state.open) return null;
    return open ? { open, failed: null } : { open };
  }

  public componentDidCatch(error: unknown) {
    if (!isChunkLoadError(error)) return;
    allowLazyRetry();
    if (this.props.retryEveryMs) {
      this.timer = window.setTimeout(() => this.setState({ failed: null }), this.props.retryEveryMs);
      return;
    }
    if (!this.state.open) return;
    // Yangi versiya chiqqan bo'lsa sabab internet emas — yuqoridagi banner bilan bir xil matn.
    const key = isMissingChunkError(error) ? "common:appUpdate" : "ui:states.chunk";
    const [title, description] = isMissingChunkError(error) ? ["title", "text"] : ["overlayTitle", "overlayDescription"];
    notify.error(i18n.t(`${key}.${title}`), { id: "lazy-overlay-failed", description: i18n.t(`${key}.${description}`) });
    this.props.onFail?.();
  }

  public componentWillUnmount() {
    window.clearTimeout(this.timer);
  }

  public render() {
    const { failed } = this.state;
    if (failed) {
      if (!isChunkLoadError(failed.error)) throw failed.error;
      return null;
    }
    return <Suspense fallback={null}>{this.props.children}</Suspense>;
  }
}

export default LazyOverlay;
