import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * «Kesh» workflow'i (`.github/workflows/cache-warm.yml`) `dev` ga push'da npm va Playwright brauzeri keshini `dev`
 * doirasida saqlaydi; PR'dagi «Deploy» uni AYNAN shu kalit bilan tiklaydi. Kalit bir joyda o'zgarsa, isitish jimgina
 * foydasiz bo'lib qoladi (har PR yana noldan `npm ci` va brauzer o'rnatadi) — shuning uchun tenglik shu yerda.
 */
const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");
const deploy = read(".github/workflows/deploy.yml");
const warm = read(".github/workflows/cache-warm.yml");

const playwrightKeys = (text: string) => [...new Set(text.match(/key: playwright-.+$/gm) ?? [])];
const npmCaches = (text: string) =>
  [...text.matchAll(/node-version-file: (\S+)\n\s+cache: (\S+)\n/g)].map(([, version, cache]) => `${version} ${cache}`);

describe("CI kesh isitish (dev) ↔ Deploy", () => {
  it("faqat `dev` ga push (va qo'lda) — PR'da yurmaydi", () => {
    expect(warm).toMatch(/on:\n\s+push:\n\s+branches: \[dev\]\n\s+workflow_dispatch:\n/);
    expect(warm).not.toContain("pull_request");
  });

  it("Playwright brauzeri keshining kaliti va yo'li Deploy bilan bir xil", () => {
    expect(playwrightKeys(deploy)).toHaveLength(1);
    expect(playwrightKeys(warm)).toEqual(playwrightKeys(deploy));
    expect(warm).toContain("path: ~/.cache/ms-playwright\n");
    expect(deploy).toContain("path: ~/.cache/ms-playwright\n");
  });

  it("npm keshi (`setup-node`, `cache: npm`) Deploy bilan bir xil sozlamada", () => {
    const deployCaches = new Set(npmCaches(deploy));
    expect([...deployCaches]).toEqual([".node-version npm"]);
    expect(npmCaches(warm)).toEqual([".node-version npm"]);
    // Runner obrazi ham bir xil — kesh versiyasi OS'ga bog'liq.
    expect(warm).toContain("runs-on: ubuntu-24.04\n");
  });
});
