/**
 * BRAUZER TARJIMASI HIMOYASI (2026-12-16: kuryer va marketlarda buyurtmaga kirganda «Kutilmagan xato»).
 *
 * Telefon tili boshqa bo'lsa Chrome o'zbekcha sahifani o'zi tarjima qiladi: har matn tugunini
 * `<font><font>tarjima</font></font>` bilan ALMASHTIRADI, asl tugun DOM'dan chiqib ketadi. React asl tugunni eslab
 * qoladi va keyingi yangilanishda uni olib tashlamoqchi (`removeChild`) yoki oldiga yangi tugun qo'ymoqchi
 * (`insertBefore`) bo'ladi → `NotFoundError` → sahifa «Kutilmagan xato» bilan yiqiladi (masalan market buyurtma
 * sahifasida holat «Yangi» → «Bekor qilindi»). React'ning ma'lum muammosi (facebook/react#11538).
 *
 * Himoya — faqat ota-bola munosabati buzilgan holatda (tarjimasiz DOM'da xatti-harakat o'zgarmaydi):
 *  - `removeChild`: tugun bu otada emas → o'z otasidan olinadi yoki (DOM'da yo'q bo'lsa) hech narsa qilinmaydi;
 *  - `insertBefore`: mo'ljal tugun bu otada emas → yangi tugun oxiriga qo'shiladi (ko'rinmay qolmaydi).
 * Tarjimali sahifada ba'zi matn eskirib qolishi mumkin — yiqilishdan yaxshi. To'g'ri yo'l — ilovaning o'z ruscha tili:
 * `<html lang>` tanlangan tilga mos (`i18n.ts`), ruscha tanlangan sahifani Chrome tarjima qilmaydi.
 *
 * Himoya ishlagani backend jurnaliga sessiyada bir marta yoziladi (`client_error`, `scope: section`) — prod'da
 * shikoyat tarjimadanmi, ko'rinib tursin.
 */

const GUARD_KEY = Symbol.for("elchi.browserTranslateGuard");

type GuardedPrototype = Node & { [GUARD_KEY]?: true };

/** Brauzer tarjimasi faolmi: Chrome `<html>` ga `translated-ltr`/`translated-rtl` klassini qo'yadi. */
const pageIsTranslated = () =>
  typeof document !== "undefined" && /\btranslated-(?:ltr|rtl)\b/.test(document.documentElement.className);

let reported = false;
const reportGuardHit = (operation: "removeChild" | "insertBefore") => {
  if (reported) return;
  reported = true;
  void import("./clientErrorReport")
    .then(({ reportClientError }) =>
      reportClientError(
        {
          message: `browser-translate-guard: ${operation} (translated=${pageIsTranslated() ? "yes" : "no"})`,
          sourcePath: typeof window === "undefined" ? "/" : window.location.pathname,
        },
        "section",
      ),
    )
    .catch(() => undefined);
};

/**
 * `Node.prototype` ga himoyani o'rnatadi (ilova boshida bir marta, `main.tsx`). Takroriy chaqiruv hech narsa
 * qilmaydi. Qaytgan funksiya asl metodlarni tiklaydi (testlar uchun).
 */
export const installBrowserTranslateGuard = (): (() => void) => {
  if (typeof Node !== "function" || !Node.prototype) return () => undefined;
  const proto = Node.prototype as GuardedPrototype;
  if (proto[GUARD_KEY]) return () => undefined;

  const originalRemoveChild = proto.removeChild;
  const originalInsertBefore = proto.insertBefore;

  proto.removeChild = function removeChild<T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) {
      reportGuardHit("removeChild");
      if (child.parentNode) originalRemoveChild.call(child.parentNode, child);
      return child;
    }
    return originalRemoveChild.call(this, child) as T;
  };

  proto.insertBefore = function insertBefore<T extends Node>(this: Node, node: T, child: Node | null): T {
    if (child && child.parentNode !== this) {
      reportGuardHit("insertBefore");
      return originalInsertBefore.call(this, node, null) as T;
    }
    return originalInsertBefore.call(this, node, child) as T;
  };

  proto[GUARD_KEY] = true;
  return () => {
    proto.removeChild = originalRemoveChild;
    proto.insertBefore = originalInsertBefore;
    delete proto[GUARD_KEY];
    reported = false;
  };
};
