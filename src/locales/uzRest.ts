/**
 * O'zbekcha tarjimalarning YADRODAN TASHQARI qismi — FAQAT TESTLARDA (`src/i18n.ts` → `loadAllSectionsForTests`).
 * Ilovada bu modul yo'q: har bo'lim matni o'z kodi bilan keladi (`vite.config.ts` → `elchi-uz-sections`). Yadro
 * (`common`, `ui`, `auth`, `notifications`) entry ichida. Ikki ro'yxat bir-birini to'ldiradi — `src/i18n.test.ts`.
 */
const bundles = import.meta.glob<Record<string, unknown>>(
  ["./uz/*.json", "!./uz/{common,ui,auth,notifications}.json"],
  { eager: true, import: "default" },
);

export default Object.fromEntries(
  Object.entries(bundles).map(([path, bundle]) => [path.replace(/^\.\/uz\/|\.json$/g, ""), bundle]),
);
