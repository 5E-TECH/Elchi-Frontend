const OS_PATTERNS: [RegExp, string][] = [
  [/Android/i, "Android"],
  [/iPhone|iPod/i, "iPhone"],
  [/iPad/i, "iPad"],
  [/Windows/i, "Windows"],
  [/CrOS/i, "ChromeOS"],
  [/Macintosh|Mac OS X/i, "macOS"],
  [/Linux/i, "Linux"],
];

// Tartib muhim: Edge/Opera/Yandex satrida «Chrome» ham bor, Chrome satrida esa «Safari».
const BROWSER_PATTERNS: [RegExp, string][] = [
  [/YaBrowser/i, "Yandex"],
  [/Edg(e|A|iOS)?\//i, "Edge"],
  [/OPR\/|Opera/i, "Opera"],
  [/SamsungBrowser/i, "Samsung Internet"],
  [/Firefox|FxiOS/i, "Firefox"],
  [/Chrome\/|CriOS/i, "Chrome"],
  [/Safari\//i, "Safari"],
];

/**
 * `user_agent` dan qisqa qurilma nomi («Android · Chrome», «Windows · Edge»). Tanilmasa (ilova, skript) — `null`,
 * u holda xom satr ko'rsatiladi. Faoliyat jurnali va buyurtma tarixi (ega 2026-12-07) — bitta manba.
 */
export const deviceFromUserAgent = (userAgent: string): string | null => {
  const os = OS_PATTERNS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const browser = BROWSER_PATTERNS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const parts = [os, browser].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
};
