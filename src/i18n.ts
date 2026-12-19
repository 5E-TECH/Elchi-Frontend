import i18n, { type BackendModule, type Resource } from "i18next";
import { initReactI18next } from "react-i18next";
import {
  readStoredLanguage,
  writeStoredLanguage,
  type StoredLanguage,
} from "./shared/lib/preferencesStorage";

const DEFAULT_LANGUAGE = "uz";
const FALLBACK_LANGUAGE = "uz";
const SUPPORTED_LANGUAGES = ["uz", "en", "ru"] as const;
type SupportedLanguage = StoredLanguage;

/**
 * ⚠️ BUNDLE ICHIDA FAQAT O'ZBEKCHA YADRO (NIFAnCvf, rzzxMItN): `common`, `ui`, `auth`, `notifications` — kirish
 * sahifasi, yuklanish ekrani, xato sahifalari va har doim chiziladigan global qatlam (xabarlar, jonli kanal, push).
 * Qolgan uz nomlar fazosi bo'lim kodi bilan birga keladi: build har modulga o'zi ishlatadigan matnlarni import qilib
 * qo'shadi (`vite.config.ts` → `elchi-uz-sections`). ru / en — `lazyLocaleBackend` orqali faqat kerak bo'lganda (har til
 * bitta `locale-<til>` chunk, vite.config.ts).
 */
const localeModules = import.meta.glob<{ default: Record<string, string | object> }>(
  "./locales/uz/{common,ui,auth,notifications}.json",
  { eager: true },
);
const lazyLocaleModules = import.meta.glob<{ default: Record<string, string | object> }>(
  "./locales/{en,ru}/*.json",
);

/**
 * i18next backend: `changeLanguage("ru")` til fayllarini YUKLAB BO'LGACH
 * yakunlanadi — chaqiruvchi (va testlar) matn tayyor bo'lishini kutadi.
 */
const lazyLocaleBackend: BackendModule = {
  type: "backend",
  init: () => undefined,
  read: (language, namespace, callback) => {
    const load =
      language === DEFAULT_LANGUAGE
        ? sectionLoaders[`./locales/uz/${namespace}.json`]
        : lazyLocaleModules[`./locales/${language}/${namespace}.json`];
    if (!load) {
      callback(null, {});
      return;
    }
    load()
      .then((module) => callback(null, module.default))
      .catch((error: unknown) => callback(error as Error, null));
  },
};

const resources = Object.entries(localeModules).reduce<Resource>(
  (accumulator, [modulePath, moduleValue]) => {
    const match = modulePath.match(/\.\/locales\/([^/]+)\/([^/]+)\.json$/);

    if (!match) {
      return accumulator;
    }

    const [, language, namespace] = match;

    if (namespace === language) {
      return accumulator;
    }

    if (!accumulator[language]) {
      accumulator[language] = {};
    }

    accumulator[language][namespace] = moduleValue.default;

    return accumulator;
  },
  {},
);

const normalizeLanguage = (language?: string | null): SupportedLanguage => {
  const normalizedLanguage = language?.toLowerCase().split("-")[0];

  if (
    normalizedLanguage &&
    SUPPORTED_LANGUAGES.includes(normalizedLanguage as SupportedLanguage)
  ) {
    return normalizedLanguage as SupportedLanguage;
  }

  return DEFAULT_LANGUAGE;
};

const getInitialLanguage = () => {
  if (typeof window === "undefined") {
    return DEFAULT_LANGUAGE;
  }

  const savedLanguage = readStoredLanguage();

  if (savedLanguage) {
    return normalizeLanguage(savedLanguage);
  }

  return DEFAULT_LANGUAGE;
};

/** Yadrodan tashqari bo'limlar (o'zbekcha, har biri alohida fayl) — odatda sahifa kodi bilan birga keladi. */
const sectionLoaders = import.meta.glob<{ default: Record<string, string | object> }>([
  "./locales/uz/*.json",
  "!./locales/uz/{common,ui,auth,notifications}.json",
]);
const SECTIONS = Object.keys(sectionLoaders).map((path) => path.replace(/^\.\/locales\/uz\/|\.json$/g, ""));

/** Testlarda `elchi-uz-sections` plagini yo'q — barcha bo'limlar test fayli yuklanishidan oldin qo'shiladi (`test/setup.ts`). */
const loadAllSectionsForTests = async () => {
  const { default: bundles } = await import("./locales/uzRest");
  for (const [namespace, bundle] of Object.entries(bundles)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, namespace, bundle, true, false);
  }
  await i18n.loadNamespaces(Object.keys(bundles));
};

let appLocales: { language: string; ready: Promise<void> } | null = null;

/**
 * Tanlangan tilda sahifa kodi yuklanishidan OLDIN kerak bo'ladigan matnlar (modul darajasida `i18n.t("ns:…")`
 * chaqiradigan kod bor — yup sxemalari):
 *   - o'zbekcha — hech narsa: har bo'lim matni shu bo'lim kodiga import qilingan (`vite.config.ts`), birga keladi;
 *   - ruscha / inglizcha — shu tilning hamma bo'limlari (til — bitta chunk, u allaqachon kelgan; zaxira o'zbekcha matn
 *     sahifa bilan keladi).
 */
const loadAppLocales = (language: string = normalizeLanguage(i18n.language)): Promise<void> => {
  if (appLocales?.language === language) return appLocales.ready;
  const load = async () => {
    if (import.meta.env.MODE === "test") await loadAllSectionsForTests();
    else if (language !== DEFAULT_LANGUAGE) await i18n.reloadResources([language], SECTIONS);
  };
  const ready = load().catch((error: unknown) => {
    appLocales = null;
    throw error;
  });
  appLocales = { language, ready };
  return ready;
};

/** To'g'ridan-to'g'ri `/login` ochildi — ru / en ning qolgan bo'limlari kirish so'rovigacha kutadi (`authService.login`). */
const startsOnLogin = () =>
  typeof window !== "undefined" && /^\/login\/?$/i.test(window.location.pathname);

/**
 * `<html lang>` — ilova tili (index.html da doim "uz" edi). Ruscha tanlangan sahifani Chrome «o'zbekcha» deb tarjima
 * qilmaydi: tarjima matn tugunlarini almashtirib, React'ni yiqitardi (`shared/lib/browserTranslateGuard.ts`).
 */
const syncDocumentLanguage = (language?: string) => {
  if (typeof document === "undefined") return;
  document.documentElement.lang = normalizeLanguage(language);
};
i18n.on("languageChanged", syncDocumentLanguage);

/** Boshlang'ich til tayyor (ru/en bo'lsa — uning fayli kelgach; `/login` da faqat yadro bo'limlari). */
const i18nReady = i18n.use(lazyLocaleBackend).use(initReactI18next).init({
  resources,
  // `resources` faqat uz — qolgan tillar backend'dan olinadi.
  partialBundledLanguages: true,
  lng: getInitialLanguage(),
  fallbackLng: FALLBACK_LANGUAGE,
  supportedLngs: [...SUPPORTED_LANGUAGES],
  nonExplicitSupportedLngs: true,
  load: "languageOnly",
  cleanCode: true,
  defaultNS: "common",
  ns: Object.keys(resources[DEFAULT_LANGUAGE] ?? {}),
  interpolation: {
    escapeValue: false,
  },
}).then((t) => (startsOnLogin() ? t : loadAppLocales().then(() => t)));

const changeAppLanguage = async (language: string) => {
  const normalizedLanguage = normalizeLanguage(language);
  writeStoredLanguage(normalizedLanguage);
  // Yangi til bo'limlari almashtirishdan OLDIN — sahifa bir lahza o'zbekcha yoki yuklanish holatida chaqnamasin.
  await loadAppLocales(normalizedLanguage).catch(() => undefined);
  return i18n.changeLanguage(normalizedLanguage);
};

export {
  i18nReady,
  loadAppLocales,
  startsOnLogin,
  DEFAULT_LANGUAGE,
  FALLBACK_LANGUAGE,
  SUPPORTED_LANGUAGES,
  changeAppLanguage,
  normalizeLanguage,
};
export default i18n;
