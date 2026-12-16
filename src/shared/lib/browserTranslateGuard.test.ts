import { afterEach, describe, expect, it, vi } from "vitest";
import { installBrowserTranslateGuard } from "./browserTranslateGuard";

const report = vi.hoisted(() => vi.fn());
vi.mock("./clientErrorReport", () => ({ reportClientError: report }));

/** Chrome tarjimasi kabi: matn tuguni `<font><font>…</font></font>` bilan almashtiriladi, asl tugun DOM'dan chiqadi. */
const translate = (text: Text) => {
  const outer = document.createElement("font");
  const inner = document.createElement("font");
  inner.textContent = `[ru] ${text.nodeValue}`;
  outer.appendChild(inner);
  text.parentNode!.replaceChild(outer, text);
  return outer;
};

const errorName = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as DOMException).name;
  }
  return null;
};

const setup = () => {
  const parent = document.createElement("div");
  const text = document.createTextNode("Yangi");
  const tail = document.createElement("span");
  parent.append(text, tail);
  return { parent, text, tail, font: translate(text) };
};

let uninstall: (() => void) | undefined;
afterEach(() => {
  uninstall?.();
  uninstall = undefined;
  report.mockClear();
});

describe("brauzer tarjimasi himoyasi (2026-12-16)", () => {
  it("himoyasiz: tarjima almashtirgan tugunni olib tashlash va oldiga qo'yish — NotFoundError (React shunda yiqiladi)", () => {
    const { parent, text } = setup();
    expect(errorName(() => parent.removeChild(text))).toBe("NotFoundError");
    expect(errorName(() => parent.insertBefore(document.createElement("b"), text))).toBe("NotFoundError");
  });

  it("removeChild: DOM'da yo'q tugun — xatosiz qaytadi, tarjima matni joyida", () => {
    uninstall = installBrowserTranslateGuard();
    const { parent, text, font } = setup();

    expect(parent.removeChild(text)).toBe(text);
    expect(parent.firstChild).toBe(font);
  });

  it("removeChild: tugun boshqa ota ichiga ko'chirilgan — o'sha otadan olinadi", () => {
    uninstall = installBrowserTranslateGuard();
    const parent = document.createElement("div");
    const wrapper = document.createElement("font");
    const text = document.createTextNode("Sotilgan");
    wrapper.append(text);
    parent.append(wrapper);

    expect(parent.removeChild(text)).toBe(text);
    expect(text.parentNode).toBeNull();
    expect(wrapper.childNodes).toHaveLength(0);
  });

  it("insertBefore: mo'ljal tugun DOM'da yo'q — yangi tugun oxiriga qo'shiladi (ko'rinmay qolmaydi)", () => {
    uninstall = installBrowserTranslateGuard();
    const { parent, text, tail } = setup();
    const added = document.createElement("b");

    expect(parent.insertBefore(added, text)).toBe(added);
    expect(parent.lastChild).toBe(added);
    expect(tail.nextSibling).toBe(added);
  });

  it("oddiy DOM'da xatti-harakat o'zgarmaydi", () => {
    uninstall = installBrowserTranslateGuard();
    const parent = document.createElement("div");
    const first = document.createElement("i");
    const second = document.createElement("u");
    parent.append(first, second);
    const added = document.createElement("b");

    parent.insertBefore(added, second);
    expect([...parent.childNodes]).toEqual([first, added, second]);
    parent.insertBefore(document.createElement("s"), null);
    expect(parent.lastChild?.nodeName).toBe("S");
    parent.removeChild(first);
    expect([...parent.childNodes].map((node) => node.nodeName)).toEqual(["B", "U", "S"]);
    expect(report).not.toHaveBeenCalled();
  });

  it("takroriy o'rnatish hech narsa qilmaydi; qaytgan funksiya asl metodlarni tiklaydi", () => {
    const original = Node.prototype.removeChild;
    uninstall = installBrowserTranslateGuard();
    const patched = Node.prototype.removeChild;
    expect(patched).not.toBe(original);

    installBrowserTranslateGuard()();
    expect(Node.prototype.removeChild).toBe(patched);

    uninstall();
    uninstall = undefined;
    expect(Node.prototype.removeChild).toBe(original);
  });

  it("himoya ishlagani backend jurnaliga bir marta yoziladi (sessiyada)", async () => {
    uninstall = installBrowserTranslateGuard();
    document.documentElement.classList.add("translated-ltr");
    try {
      const { parent, text } = setup();
      parent.removeChild(text);
      parent.insertBefore(document.createElement("b"), text);
      await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(1));
      expect(report).toHaveBeenCalledWith(
        expect.objectContaining({ message: "browser-translate-guard: removeChild (translated=yes)" }),
        "section",
      );
    } finally {
      document.documentElement.classList.remove("translated-ltr");
    }
  });
});
