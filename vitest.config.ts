import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { NODE_ENVIRONMENT_TESTS } from "./src/test/nodeEnvironmentTests";

// Testlar doim Toshkent vaqtida yuradi (ilova foydalanuvchilari va «Visual» sahnalari ham shu mintaqada). Aks holda
// mahalliy kompyuterda (UTC+5) o'tgan test GitHub runner'ida (UTC) yiqiladi — 2026-10-22 dagi deploy #139/#140
// shunday to'xtagan edi. Fork ishchilari muhitni shu jarayondan oladi; qo'riqchi — `src/test/timezone.test.ts`.
process.env.TZ = "Asia/Tashkent";

// Playwright e2e (tests/e2e) — `npm run test:e2e` bilan, vitest emas.
const exclude = [...configDefaults.exclude, "tests/e2e/**"];

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    css: true,
    // jsdom + Ant Design/Highcharts suites are memory-heavy. The default
    // thread pool heavily contended on this project and looked hung with no
    // progress. A small fork pool is slower per worker but deterministic.
    pool: "forks",
    // Lokal sukut 2 (16 GB Mac). CI'da `VITEST_MAX_WORKERS` (deploy.yml): runner'da 4 yadro. CLI'dagi `--maxWorkers`
    // bu yerda ishlamaydi — `projects` (`extends: true`) shu qiymatni meros oladi va u ustun turadi.
    maxWorkers: Number(process.env.VITEST_MAX_WORKERS) || 2,
    testTimeout: 10_000,
    hookTimeout: 10_000,
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      reportsDirectory: "./coverage",
    },
    // Ikki loyiha: `dom` — sukut (jsdom + `setup.ts`), `node` — DOM'siz sof mantiq testlari
    // (`src/test/nodeEnvironmentTests.ts`): jsdom va to'liq setup'ni har faylda qurmaydi. Ro'yxatda bo'lmagan har test
    // (yangilari ham) `dom` da. `npm test` ikkalasini yuradi; `--shard` ikkala loyiha fayllarini birga bo'ladi.
    projects: [
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          setupFiles: "./src/test/setup.ts",
          exclude: [...exclude, ...NODE_ENVIRONMENT_TESTS],
        },
      },
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          setupFiles: "./src/test/setup.node.ts",
          include: NODE_ENVIRONMENT_TESTS,
          exclude,
        },
      },
    ],
  },
});
