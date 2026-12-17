import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * «Kesh» workflow'i (`.github/workflows/cache-warm.yml`) `dev` ga push'da `node_modules`, npm va Playwright brauzeri
 * keshini `dev` doirasida saqlaydi; PR'dagi «Deploy» uni AYNAN shu kalit bilan tiklaydi (`.github/actions/npm-ci`). Kalit bir joyda o'zgarsa, isitish jimgina
 * foydasiz bo'lib qoladi (har PR yana noldan `npm ci` va brauzer o'rnatadi) — shuning uchun tenglik shu yerda.
 */
const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");
const deploy = read(".github/workflows/deploy.yml");
const warm = read(".github/workflows/cache-warm.yml");
const action = read(".github/actions/npm-ci/action.yml");

const playwrightKeys = (text: string) => [...new Set(text.match(/key: playwright-.+$/gm) ?? [])];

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

  it("npm o'rnatish faqat `.github/actions/npm-ci` orqali — kesh kaliti bitta joyda", () => {
    for (const [name, text] of [
      ["deploy", deploy],
      ["warm", warm],
    ] as const) {
      expect(text, name).not.toContain("actions/setup-node");
      expect(text, name).not.toMatch(/run: npm ci/);
    }
    expect(action).toMatch(/node-version-file: \.node-version\n\s+cache: npm\n/);
    // Kalit: obraz + Node ABI + lock hash'i. Lock o'zgarsa — boshqa kalit, toza `npm ci`.
    expect(action).toContain("${ImageOS:-image}-abi${abi}-${LOCK_HASH}");
    expect(action).toContain("LOCK_HASH: ${{ hashFiles('package-lock.json') }}");
    expect(action).toContain("node -p 'process.versions.modules'");
    // Qisman mos (boshqa lock'ning) `node_modules` hech qachon tiklanmaydi.
    expect(action).not.toMatch(/^\s+restore-keys:/m);
    // Saqlash post-step'da emas (job davomidagi yozuvlar keshga tushardi) — faqat `npm ci` dan keyin, `save` rejimida.
    expect(action).not.toMatch(/uses: actions\/cache@/);
    expect(action).toMatch(/- name: npm ci\n[\s\S]*run: npm ci\n\n\s+- name: node_modules keshini saqlash\n\s+if: inputs\.node-modules == 'save'/);
  });

  it("PR faqat o'qiydi, deploy yo'li keshsiz, saqlash faqat «Kesh» (dev) da", () => {
    const modes = (text: string) => [...text.matchAll(/uses: \.\/\.github\/actions\/npm-ci\n(?:.*\n)*?\s+node-modules: (.+)\n/g)].map((match) => match[1]);
    const pr = "${{ github.event_name == 'pull_request' && 'restore' || 'off' }}";
    // quality, unit, e2e, e2e hisoboti — PR'da `restore`, push'da (`test`/`main`) `off`; deploy job'i — doim `off`.
    expect(modes(deploy)).toEqual([pr, pr, pr, pr, '"off"']);
    expect(modes(warm)).toEqual(["save"]);
    // Runner obrazi kalitda — «Kesh» va «Deploy» job'lari bir xil obrazda.
    expect(warm).toContain("runs-on: ubuntu-24.04\n");
    expect([...new Set(deploy.match(/runs-on: .+/g))]).toEqual(["runs-on: ubuntu-24.04"]);
  });
});
