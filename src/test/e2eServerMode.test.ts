import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SOURCE_MODULE_SPECS } from "../../tests/e2e/support/sourceModuleSpecs";

/**
 * CI'da e2e build qilingan ilovada yuradi (`E2E_SERVER=build`, `playwright.config.ts`). Brauzerda manba modulini
 * (`import("/src/...")`) import qiladigan spec'ni faqat dev server beradi — u `SOURCE_MODULE_SPECS` da bo'lmasa,
 * CI'da 404/MIME xatosi bilan yiqiladi (lokalda dev server'da esa o'tib ketadi).
 */
const root = process.cwd();
const e2eDir = resolve(root, "tests/e2e");
const specs = readdirSync(e2eDir).filter((name) => name.endsWith(".spec.ts"));
/** `import("/src/…")` yoki modul so'rovini ushlovchi regex (`/\/src\/main\.tsx/`) — manba moduli URL'iga tayanadi. */
const importsSource = (name: string) =>
  /import\(\s*["'`]\/src\/|\\\/src\\\//.test(readFileSync(join(e2eDir, name), "utf8"));

describe("e2e serveri: build (CI) va manba modullari", () => {
  it("manba moduli URL'iga (`/src/`) tayanadigan har spec — `SOURCE_MODULE_SPECS` da (dev server'da yuradi)", () => {
    const needSource = specs.filter(importsSource);
    expect(needSource.length).toBeGreaterThan(0);
    expect(needSource.filter((name) => !SOURCE_MODULE_SPECS.test(name))).toEqual([]);
  });

  it("`SOURCE_MODULE_SPECS` da ortiqcha spec yo'q (qolganlari build'da, tezroq)", () => {
    expect(specs.filter((name) => SOURCE_MODULE_SPECS.test(name) && !importsSource(name))).toEqual([]);
  });

  it("CI e2e qadami build rejimida", () => {
    const workflow = readFileSync(resolve(root, ".github/workflows/deploy.yml"), "utf8");
    const step = workflow.slice(workflow.indexOf("- name: E2E (Playwright)\n"));
    expect(step.slice(0, step.indexOf("\n      - "))).toMatch(/\n\s+E2E_SERVER: build\n/);
  });
});
