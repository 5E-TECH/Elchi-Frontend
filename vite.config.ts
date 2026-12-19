import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fillInlineScriptHashes, inlineScriptHashes } from "./scripts/csp-headers.mjs";
import {
  STAGING_ROBOTS_TXT,
  stagingApiTarget,
  stagingHeaders,
  stagingIndexHtml,
  stagingManifest,
  stagingServiceWorker,
} from "./scripts/staging-build.mjs";
import { findSections } from "./scripts/uz-sections.mjs";

const usePolling = process.env.VITE_USE_POLLING !== "false";

/**
 * Birinchi chizish uchun kerak bo'ladigan lazy chunklar entry bilan PARALLEL yuklansin (rzzxMItN): aks holda ular
 * entry yuklanib bajarilgandan KEYIN so'raladi — sekin mobil tarmoqda +0,5 s.
 *   - `/login` — kirish sahifasi chunklari (`src/features/auth`);
 *   - boshqa yo'llar — menyu va yuqori panel (`widgets/layout/dashboardLayout`) o'z matnlari bilan.
 * Fayl nomlari xeshli — build oxirida bundle'dan olinadi; entry'ning o'zi yuklaydigan chunklar takrorlanmaydi.
 * Skript `<meta charset>` dan keyin, stylesheet'lardan OLDIN turadi: ichki skript oldingi CSS yuklanishini kutardi.
 */
const firstPaintPreload = (): Plugin => {
  let base = "/";
  return {
    name: "elchi-first-paint-preload",
    apply: "build",
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle }) {
        if (!bundle) return html;
        const chunks = Object.values(bundle).flatMap((item) => (item.type === "chunk" ? [item] : []));
        const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
        const graph = (fileName: string, seen = new Set<string>()) => {
          if (seen.has(fileName)) return seen;
          seen.add(fileName);
          byName.get(fileName)?.imports.forEach((name) => graph(name, seen));
          return seen;
        };
        const entry = chunks.find((chunk) => chunk.isEntry);
        const chunkOf = (source: string) => chunks.find((chunk) => chunk.facadeModuleId?.endsWith(source));
        const login = chunkOf("/src/features/auth/index.tsx");
        const shell = chunkOf("/src/widgets/layout/dashboardLayout.tsx");
        if (!entry || !login || !shell) {
          throw new Error("elchi-first-paint-preload: entry, login yoki dashboardLayout chunki topilmadi");
        }
        const eager = graph(entry.fileName);
        const extra = (chunk: { fileName: string }) =>
          [...graph(chunk.fileName)].filter((name) => !eager.has(name)).map((name) => `${base}${name}`);
        const files = JSON.stringify({ login: extra(login), app: extra(shell) });
        const script =
          `<script>(()=>{const f=${files};for(const href of /^\\/login\\/?$/i.test(location.pathname)?f.login:f.app){` +
          `const l=document.createElement("link");l.rel="modulepreload";l.crossOrigin="";l.href=href;document.head.appendChild(l)}})()</script>`;
        const charset = /<meta charset="UTF-8" \/>/;
        if (!charset.test(html)) throw new Error("elchi-first-paint-preload: index.html da <meta charset> topilmadi");
        return html.replace(charset, (tag) => `${tag}\n    ${script}`);
      },
    },
  };
};

/**
 * O'ZBEKCHA MATNLAR BO'LIM BILAN BIRGA (sekin internet, 7-qadam). Ilgari hamma bo'limning matnlari bitta faylda (177 KB)
 * kelardi va birinchi chizish shu faylni kutardi. Endi har manba moduliga u ishlatadigan bo'limlar import qilib qo'shiladi:
 * Rollup matnni shu kod bilan birga yuklaydi, boshqa bo'limlarniki kelmaydi. Yadro (`common`, `ui`, `auth`,
 * `notifications`) — entry ichida (`src/i18n.ts`). Vitest'da plagin yo'q: hamma matn oldindan qo'shiladi.
 * `enforce` yo'q — kod esbuild'dan o'tib keladi: izohlardagi misollar (`t("orders:…")`) ortiqcha matn tortmaydi.
 */
const CORE_SECTIONS = ["common", "ui", "auth", "notifications"];
const uzSections = (): Plugin => {
  const PREFIX = "virtual:uz-section/";
  let root = "";
  let known: ReadonlySet<string> = new Set();
  return {
    name: "elchi-uz-sections",
    configResolved(config) {
      root = config.root;
      known = new Set(
        readdirSync(resolve(root, "src/locales/uz"))
          .map((file) => file.replace(/\.json$/, ""))
          .filter((name) => !CORE_SECTIONS.includes(name)),
      );
    },
    resolveId: (id) => (id.startsWith(PREFIX) ? `\0${id}` : null),
    load(id) {
      if (!id.startsWith(`\0${PREFIX}`)) return null;
      const name = id.slice(PREFIX.length + 1);
      return (
        `import { registerSection } from ${JSON.stringify(resolve(root, "src/locales/registerSection.ts"))};\n` +
        `import texts from ${JSON.stringify(resolve(root, `src/locales/uz/${name}.json`))};\n` +
        `registerSection(${JSON.stringify(name)}, texts);\n`
      );
    },
    transform(code, id) {
      const file = id.split("?")[0];
      if (!file.startsWith(resolve(root, "src")) || !/\.tsx?$/.test(file) || file === resolve(root, "src/i18n.ts")) return null;
      const sections = findSections(code, known);
      if (sections.length === 0) return null;
      // Birinchi satr boshiga qo'shiladi — satr raqamlari (source map) o'zgarmaydi.
      return { code: sections.map((name) => `import "${PREFIX}${name}";`).join("") + code, map: null };
    },
  };
};

/**
 * Bo'lim fayllarini jim qayta urinish bilan yuklash (`src/shared/lib/chunkWarmup.ts`): Vite'ning dinamik import
 * yordamchisi `import()` dan OLDIN fayllarni `fetch` bilan keshga oladi. Brauzer yiqilgan `import()` ni eslab qoladi —
 * xatodan keyin qayta urinish kech. Yordamchining shakli o'zgarsa (Vite yangilansa) build yiqiladi, jim o'tib ketmaydi.
 */
const chunkWarmup = (): Plugin => {
  let warmupModule = "";
  return {
    name: "elchi-chunk-warmup",
    apply: "build",
    configResolved(config) {
      warmupModule = resolve(config.root, "src/shared/lib/chunkWarmup.ts");
    },
    transform(code, id) {
      if (id !== "\0vite/preload-helper.js") return null;
      const marker = "export const __vitePreload = ";
      if (!code.includes(marker) || !code.includes("const assetsURL = ")) {
        throw new Error("elchi-chunk-warmup: Vite dinamik import yordamchisi o'zgargan (vite.config.ts)");
      }
      return {
        code:
          `import { ownChunkUrls, warmChunks } from ${JSON.stringify(warmupModule)};\n` +
          code.replace(marker, "const vitePreload = ") +
          `\nexport const __vitePreload = (baseModule, deps, importerUrl) =>\n` +
          `  warmChunks(deps && deps.length > 0 ? deps.map((dep) => assetsURL(dep, importerUrl)) : ownChunkUrls(baseModule, import.meta.url))\n` +
          `    .then(() => vitePreload(baseModule, deps, importerUrl));\n`,
        map: null,
      };
    },
  };
};

/**
 * TEST muhit (staging) build'i — faqat `npm run build:staging` (`vite build --mode staging`, `.env.staging` →
 * `VITE_APP_ENV=staging`): test API hosti (https, production emas — aks holda build yiqiladi) va bir domenli API
 * belgisi (`VITE_BASE_URL=/api/` → `sameOrigin`, Worker proksi — `worker/index.ts`). Boshqa rejimlarda (production,
 * development, test, visual) — `null`, quyidagi pluginlar production chiqishiga tegmaydi.
 */
const stagingTarget = (env: Record<string, string>) =>
  env.VITE_APP_ENV === "staging" ? stagingApiTarget(env) : null;

/**
 * CSP xeshlari (KwodkKWY): `public/_headers` → `dist/_headers` nusxasidagi `{{INLINE_SCRIPT_HASHES}}` o'rniga
 * yakuniy `dist/index.html` ichki skriptlarining `'sha256-…'` xeshlari yoziladi (preload skripti har build'da
 * o'zgaradi). Hisoblanmasa build yiqiladi (`scripts/csp-headers.mjs`).
 * Staging'da shu yerning o'zida API hosti test API'ga almashadi va `X-Robots-Tag` qo'shiladi
 * (`scripts/staging-build.mjs`); production'da `_headers` avvalgidek.
 */
const cspInlineScriptHashes = (): Plugin => {
  let outDir = "dist";
  let staging: ReturnType<typeof stagingTarget> = null;
  return {
    name: "elchi-csp-inline-script-hashes",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      staging = stagingTarget(config.env);
    },
    writeBundle() {
      const headersPath = resolve(outDir, "_headers");
      const htmlPath = resolve(outDir, "index.html");
      if (!existsSync(headersPath) || !existsSync(htmlPath)) {
        throw new Error("elchi-csp-inline-script-hashes: dist/_headers yoki dist/index.html topilmadi");
      }
      const hashes = inlineScriptHashes(readFileSync(htmlPath, "utf8"));
      const headers = fillInlineScriptHashes(readFileSync(headersPath, "utf8"), hashes);
      writeFileSync(headersPath, staging ? stagingHeaders(headers, staging.apiHost) : headers);
    },
  };
};

/**
 * TEST muhit (staging): saytni production'dan adashtirib bo'lmasin — `index.html` (noindex, «[TEST]» sarlavha, PWA
 * nomlari), `manifest.webmanifest` («… TEST» nom), `sw.js` («[TEST]» bildirishnoma sarlavhasi), `robots.txt`
 * (`Disallow: /`). Almashtirish joyi topilmasa — build yiqiladi (`scripts/staging-build.mjs`). Production'da hech
 * narsa qilmaydi. Ekrandagi «TEST muhit» belgisi — `src/widgets/staging-banner`.
 */
const stagingBuild = (): Plugin => {
  let outDir = "dist";
  let enabled = false;
  const rewrite = (file: string, transform: (source: string) => string) => {
    const path = resolve(outDir, file);
    if (!existsSync(path)) throw new Error(`elchi-staging-build: dist/${file} topilmadi`);
    writeFileSync(path, transform(readFileSync(path, "utf8")));
  };
  return {
    name: "elchi-staging-build",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      enabled = stagingTarget(config.env) !== null;
      // Cloudflare Workers Builds (dashboard'dagi git integratsiyasi; `WORKERS_CI_BRANCH` ni o'zi beradi) `test`
      // branchidan PRODUCTION rejimida build qilmasin: aks holda test kodi production Worker `elchi-frontend` ga
      // versiya bo'lib yuklanardi. `test` → faqat `npm run build:staging` + `wrangler deploy --env staging`.
      if (!enabled && process.env.WORKERS_CI_BRANCH === "test") {
        throw new Error("elchi-staging-build: `test` branchi production rejimida build qilinmaydi (npm run build:staging)");
      }
    },
    transformIndexHtml: { order: "pre", handler: (html) => (enabled ? stagingIndexHtml(html) : html) },
    writeBundle() {
      if (!enabled) return;
      rewrite("manifest.webmanifest", stagingManifest);
      rewrite("sw.js", stagingServiceWorker);
      rewrite("robots.txt", () => STAGING_ROBOTS_TXT);
    },
  };
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [uzSections(), react(), tailwindcss(), firstPaintPreload(), chunkWarmup(), cspInlineScriptHashes(), stagingBuild()],
  server: {
    watch: {
      ignored: [
        "**/node_modules/**",
        "**/dist/**",
        "**/.git/**",
        "**/.vite/**",
        "**/coverage/**",
        "**/playwright-report/**",
        "**/test-results/**",
      ],
      usePolling,
      interval: 500,
    },
  },
  build: {
    outDir: "dist",
    /**
     * Brauzer bazasi (js9ndYwA) — `package.json` → `browserslist` bilan bir xil: Chrome / Edge / Firefox 90+,
     * Safari / iOS 15.4+. JS sintaksisi shu bazaga tushiriladi (`??=`, private maydon, `static {}` — ES2020);
     * `src/test/browserTarget.test.ts` ikkalasini solishtiradi.
     * ⚠️ CSS: Tailwind v4 to'liq ko'rinish uchun Safari 16.4+ (`color-mix`, `@property`) talab qiladi; 15.4–16.3 da
     * Tailwind'ning `@supports` zaxiralari ishlaydi, `color-mix` li tokenlar (index.css) esa chizilmasligi mumkin.
     * `@vitejs/plugin-legacy` qo'shilmadi: 15.4 dan eski iOS (iPhone 6S / 7 / SE1 — iOS 15.8 gacha bo'lsa ham) bu bazadan
     * tashqarida. ES2020 sintaksisini o'qiy olmaydiganida (iOS / Safari < 13.1, Chrome < 80) `index.html` dagi sintaksis
     * sinovi darhol «Brauzeringiz eskirgan» ko'rsatadi (taymer yo'q — sekin internetda soxta chiqmaydi); 13.1–15.3 da
     * ilova ochiladi, lekin `.at()` / `Object.hasOwn` ishlatilgan joylar yiqilishi mumkin.
     */
    target: ["es2020", "safari15", "chrome90"],
    // Shriftlar (Manrope woff2) hech qachon CSS ichiga base64 bo'lib kirmaydi: kichik bo'lak (cyrillic-ext) ham
    // render-bloklovchi CSS'ni og'irlashtirmasin — alohida, xeshli, 1 yil keshlanadigan fayl.
    assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined),
    rollupOptions: {
      output: {
        // Faqat tarjima bo'lgan chunk — `uz-orders-….js` (`scripts/check-bundle.mjs` va tarmoq panelida ajralib tursin).
        chunkFileNames: ({ moduleIds }) =>
          moduleIds.length > 0 && moduleIds.every((id) => /uz-section\/|\/src\/locales\/uz\//.test(id))
            ? "assets/uz-[name]-[hash].js"
            : "assets/[name]-[hash].js",
        manualChunks(id) {
          // Har til (ru / en) — bitta chunk: til almashganda 30 ta mayda so'rov emas.
          // uz bundle ichida qoladi (i18n.ts — eager).
          const locale = /\/src\/locales\/(en|ru)\//.exec(id)?.[1];
          if (locale) {
            return `locale-${locale}`;
          }

          if (!id.includes("node_modules")) {
            return;
          }

          if (id.includes("react-router")) {
            return "vendor-router";
          }

          if (id.includes("@reduxjs") || id.includes("react-redux")) {
            return "vendor-state";
          }

          if (id.includes("@tanstack/react-query")) {
            return "vendor-query";
          }

          if (
            id.includes("/react/") ||
            id.includes("/react-dom/") ||
            id.includes("scheduler")
          ) {
            return "vendor-react";
          }

          // ⚠️ antd uchun yagona `vendor-antd` chunk YO'Q (2UGfsfOl): u butun
          // kutubxonani (326 KB gzip) har sahifada eager qilardi. Vite antd
          // komponentlarini ularni ishlatadigan route chunklariga o'zi bo'ladi.

          // ⚠️ recharts/d3 uchun ham qo'lda chunk yo'q: antd qoidasi olingach bu
          // qoida `vendor-charts` (112 KB gzip) ni entry'ga eager tortardi.
          // Grafiklar faqat ularni ko'rsatadigan (lazy) widget chunklarida.

          // ⚠️ jsPDF / html2canvas uchun qo'lda chunk YO'Q (z4uyw52T): u Vite
          // preload-helper'ni o'sha chunkka tortib, jsPDF'ni har sahifada (hatto
          // /login da) yuklatardi. Ular faqat dinamik import orqali keladi.

          // ─── Qo'shimcha chunk ajratmalar ────────────────────────────────
          if (id.includes("lucide-react")) {
            return "vendor-icons";
          }

          if (id.includes("i18next") || id.includes("react-i18next")) {
            return "vendor-i18n";
          }

        },
      },
    },
  },
});
