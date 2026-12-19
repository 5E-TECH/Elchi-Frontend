// dizayn-v2: shell
import { memo } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useHistoryControls } from "../../../shared/lib/navigationHistory";
import { IconButton } from "../../../shared/ui/primitives";

/**
 * «Orqaga» va «Oldinga» — faqat kompyuterga o'rnatilgan ilovada (ega 2026-12-19): u yerda brauzerning o'z tugmalari
 * yo'q. Sahifalar to'liq manzili (filtr, qidiruv, sahifa raqami) bilan eslab qolinadi; boradigan joy bo'lmasa tugma
 * o'chiq. Maket yo'q — eng yaqini yuqori paneldagi ikonka tugmalar (`tizim-states-navigation` 02). Telefonda (< 768)
 * panel tor — chizilmaydi.
 */
const HistoryButtons = () => {
  const { t } = useTranslation("ui");
  const { canGoBack, canGoForward, goBack, goForward } = useHistoryControls();

  return (
    <div role="group" aria-label={t("header.history.label")} className="flex shrink-0 items-center gap-1 max-md:hidden">
      <IconButton label={t("header.history.back")} icon={ArrowLeft} disabled={!canGoBack} onClick={goBack} />
      <IconButton label={t("header.history.forward")} icon={ArrowRight} disabled={!canGoForward} onClick={goForward} />
    </div>
  );
};

export default memo(HistoryButtons);
