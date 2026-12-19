import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findSections, unresolvedSections } from "../../scripts/uz-sections.mjs";

/**
 * Sekin internet, 7-qadam: o'zbekcha matnlar bo'lim kodi bilan birga keladi — build qaysi modulga qaysi matn kerakligini
 * kod matnidan biladi (`scripts/uz-sections.mjs`). Kod notanish shaklda yozilsa, matn o'rniga kalit chiqardi: shu test
 * yiqiladi, shaklni o'zgartiring yoki skanerga qo'shing.
 */
const SRC = join(process.cwd(), "src");
const sections = new Set(readdirSync(join(SRC, "locales/uz")).map((file) => file.replace(/\.json$/, "")));
const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$|^test\/|\.d\.ts$/.test(file))
  .map((file) => ({ file, code: readFileSync(join(SRC, file), "utf8") }));

describe("bo'lim matnlari koddan topiladi", () => {
  it.each([
    ['t("orders:title")', ["orders"]],
    ["t(`orders:status.${key}`)", ["orders"]],
    ['const schema = { key: "branches:validation.name" }', ["branches"]],
    ['useTranslation("orders")', ["orders"]],
    ['useTranslation(["orders", "users"])', ["orders", "users"]],
    ['useTranslation([\n  "orders",\n  "users",\n])', ["orders", "users"]],
    ['t("title", { ns: "products" })', ["products"]],
    ['<Trans ns="courierBulk" />', ["courierBulk"]],
    ['i18n.getFixedT(language, "scan")', ["scan"]],
    ['export const ORDER_STATUS_NS = "status";', ["status"]],
    ['t("title"); const tab = "orders"; fetch("https://orders.uz")', []],
  ])("%s", (code, expected) => {
    expect(findSections(code, sections)).toEqual(expected);
  });

  it("`useTranslation(...)` da nomi bilinmaydigan bo'lim yo'q (faqat matn yoki `…_NS` konstantasi)", () => {
    expect(unresolvedSections("useTranslation(section)")).toEqual(["section"]);
    const unknown = sources.flatMap(({ file, code }) => unresolvedSections(code).map((name) => `${file}: ${name}`));
    expect(unknown).toEqual([]);
  });

  it("`ns` o'zgaruvchidan berilmaydi va kalit oldidagi bo'lim hisoblanmaydi", () => {
    const computed = sources.flatMap(({ file, code }) => [
      ...[...code.matchAll(/\bns:\s*([A-Za-z_$][\w$.]*)/g)]
        .map(([, name]) => name)
        .filter((name) => !/_(NS|NAMESPACE)$/.test(name) && file !== "i18n.ts"),
      ...[...code.matchAll(/\bt\(\s*`\$\{[^}]*\}:[^`]*`/g)].map(([call]) => call),
    ].map((found) => `${file}: ${found}`));
    expect(computed).toEqual([]);
  });

  it("`useTranslation` ga berilgan har bo'lim haqiqatan bor (yozuv xatosi ekranda kalit bo'lib chiqardi)", () => {
    const missing = sources.flatMap(({ file, code }) =>
      [...code.matchAll(/\buseTranslation\(\s*(\[[^\]]*\]|["'][\w-]+["'])/g)]
        .flatMap(([, args]) => [...args.matchAll(/["']([\w-]+)["']/g)].map(([, name]) => name))
        .filter((name) => !sections.has(name))
        .map((name) => `${file}: ${name}`),
    );
    expect(missing).toEqual([]);
  });
});
