import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NODE_ENVIRONMENT_TESTS } from "./nodeEnvironmentTests";

// `node` loyihasi ro'yxati (`vitest.config.ts`). Xato yozuv testni jimgina `dom` ga qaytarmaydi, lekin chalkashtiradi:
// yo'q fayl — hech narsani tezlashtirmaydi; DOM ishlatadigan test esa `node` da «document is not defined» bilan yiqiladi.
describe("node muhitidagi testlar ro'yxati", () => {
  it("har yozuv — mavjud .test.ts fayl, takrorsiz va tartiblangan", () => {
    const missing = NODE_ENVIRONMENT_TESTS.filter((file) => !existsSync(file));
    expect(missing).toEqual([]);
    expect(NODE_ENVIRONMENT_TESTS.filter((file) => !file.endsWith(".test.ts"))).toEqual([]);
    expect(new Set(NODE_ENVIRONMENT_TESTS).size).toBe(NODE_ENVIRONMENT_TESTS.length);
    expect(NODE_ENVIRONMENT_TESTS).toEqual([...NODE_ENVIRONMENT_TESTS].sort());
  });

  it("ro'yxatdagi testlar DOM vositalarini ishlatmaydi", () => {
    const domTools = /@testing-library\/|\brenderHook\b|\bdocument\.|@vitest-environment/;
    // Shu faylning o'zi (qolip matni) hisobga olinmaydi.
    const offenders = NODE_ENVIRONMENT_TESTS.filter(
      (file) => !file.endsWith("/nodeEnvironmentTests.test.ts") && domTools.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("shu qo'riqchi ham node'da (ro'yxat bo'sh emas)", () => {
    expect(NODE_ENVIRONMENT_TESTS).toContain("src/test/nodeEnvironmentTests.test.ts");
    expect(NODE_ENVIRONMENT_TESTS.length).toBeGreaterThan(200);
  });
});
