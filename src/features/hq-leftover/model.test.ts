import { beforeAll, describe, expect, it } from "vitest";
import i18n, { i18nReady } from "../../i18n";
import {
  describeHqLeftover,
  hqLeftoverLine,
  hqLeftoverReceiveErrorText,
  hqLeftoverRef,
  isHqLeftoverCandidate,
  parseHqLeftoverReceive,
  parseHqLeftoverScan,
  parseHqLeftoverSummary,
} from "./model";

const t = i18n.t.bind(i18n);

beforeAll(async () => {
  await i18nReady;
  await i18n.changeLanguage("uz");
});

const rejection = (status: number, reason: string, details: Record<string, unknown> = {}, message = "backend matni") =>
  Object.assign(new Error("x"), { response: { status, data: { statusCode: status, message, data: { reason, details } } } });

const RAW = {
  order_id: "417",
  order_number: "EL-100417",
  hq_post_id: "73",
  left_behind: { reason: "damaged", reason_label: "Shikastlangan", first_left_at: "2026-12-25T10:00:00.000Z" },
  region: { id: "13", name: "Xorazm" },
  branch: { id: "7", name: "Filial" },
  region_match: true,
  can_receive: true,
};

describe("Bosh ofis qoldig'i — javobni o'qish (ZQ5cb1KC TC8)", () => {
  it("skan javobi: id, raqam, pochta, viloyat, qabul imkoni", () => {
    expect(parseHqLeftoverScan(RAW)).toEqual({
      orderId: "417",
      orderNumber: "EL-100417",
      hqPostId: "73",
      regionName: "Xorazm",
      regionMatch: true,
      canReceive: true,
    });
  });

  it("viloyat mos emas — `can_receive` kelsa ham qabul yo'q; shakli noto'g'ri — null", () => {
    expect(parseHqLeftoverScan({ ...RAW, region_match: false, can_receive: true })?.canReceive).toBe(false);
    expect(parseHqLeftoverScan({ order_id: "0" })).toBeNull();
    expect(parseHqLeftoverScan(null)).toBeNull();
    expect(parseHqLeftoverScan([RAW])).toBeNull();
  });

  it("qabul javobi: `received: false` — jo'natildi, qabul kiruvchi pochtada", () => {
    expect(parseHqLeftoverReceive({ ...RAW, received: false, receive_error: "timeout" })).toMatchObject({
      orderId: "417",
      received: false,
      receiveError: "timeout",
    });
    expect(parseHqLeftoverReceive({ ...RAW, received: true })?.received).toBe(true);
  });

  it("bosh sahifa soni: manfiy/noto'g'ri qiymat — 0", () => {
    const now = Date.parse("2026-12-27T12:00:00.000Z");
    expect(
      parseHqLeftoverSummary({ count: 4, posts_count: "2", oldest_left_at: "2026-12-25T10:00:00.000Z" }, now),
    ).toEqual({ count: 4, postsCount: 2, oldestLeftAt: "2026-12-25T10:00:00.000Z", oldestAgeDays: 2 });
    expect(parseHqLeftoverSummary({ count: -1, posts_count: "x" }, now)).toEqual({
      count: 0,
      postsCount: 0,
      oldestLeftAt: null,
      oldestAgeDays: 0,
    });
    expect(parseHqLeftoverSummary(undefined).count).toBe(0);
  });

  it("faqat 403 `order_not_in_your_branch` — qoldiq so'raladi", () => {
    expect(isHqLeftoverCandidate(rejection(403, "order_not_in_your_branch"))).toBe(true);
    expect(isHqLeftoverCandidate(rejection(404, "order_not_in_your_branch"))).toBe(false);
    expect(isHqLeftoverCandidate(rejection(403, "post_receive_manager_only"))).toBe(false);
    expect(isHqLeftoverCandidate(new Error("network"))).toBe(false);
  });
});

describe("Bosh ofis qoldig'i — matnlar", () => {
  const scan = parseHqLeftoverScan(RAW)!;

  it("viloyat mos — «Bosh ofisda skanerlanmay qolgan (Pochta №73)», to'siq yo'q", () => {
    const text = describeHqLeftover(t, scan);
    expect(text).toEqual({
      title: "Bosh ofisda skanerlanmay qolgan",
      line: "Bu buyurtma Bosh ofisda skanerlanmay qolgan (Pochta №73)",
      blocker: null,
    });
    expect(hqLeftoverLine(text)).toBe("Bu buyurtma Bosh ofisda skanerlanmay qolgan (Pochta №73)");
    expect(hqLeftoverRef(scan)).toBe("№EL-100417");
    expect(hqLeftoverRef({ orderId: "417", orderNumber: null })).toBe("№EL-100417");
  });

  it("boshqa viloyat — qaysi viloyatga tegishli; menejer emas — kim qabul qiladi", () => {
    expect(describeHqLeftover(t, { ...scan, regionMatch: false, canReceive: false }).blocker).toBe(
      "Tegishli viloyat: Xorazm — bu filial qabul qila olmaydi",
    );
    expect(describeHqLeftover(t, { ...scan, regionMatch: false, canReceive: false, regionName: null }).blocker).toBe(
      "Buyurtma boshqa viloyatga tegishli — bu filial qabul qila olmaydi",
    );
    expect(describeHqLeftover(t, { ...scan, canReceive: false }).blocker).toBe("Qabul qilishni filial menejeri bajaradi");
  });

  it("«Qabul qilish» rad sabablari — lokal matn, noma'lum sabab — backend matni", () => {
    expect(hqLeftoverReceiveErrorText(t, rejection(409, "hq_leftover_other_region", { region: { name: "Navoiy" } }))).toBe(
      "Tegishli viloyat: Navoiy — bu filial qabul qila olmaydi",
    );
    expect(hqLeftoverReceiveErrorText(t, rejection(403, "hq_leftover_manager_only"))).toBe(
      "Qabul qilishni filial menejeri bajaradi",
    );
    expect(hqLeftoverReceiveErrorText(t, rejection(404, "hq_leftover_not_found"))).toBe(
      "Bu buyurtma endi Bosh ofis qoldiqlari orasida yo'q — sahifani yangilab, qayta skanerlang",
    );
    expect(hqLeftoverReceiveErrorText(t, rejection(409, "post_invalid_status", {}, "Pochta holati mos emas"))).toBe(
      "Pochta holati mos emas",
    );
  });
});
