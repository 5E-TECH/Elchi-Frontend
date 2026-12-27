import { describe, expect, it } from "vitest";
import i18n from "../../../i18n";
import type { TrackingEvent } from "../../../entities/order";
import { describeTrackingEvent } from "./describeTrackingEvent";

/** Tarix yozuvi → jumla («Rol **aktyor** …»), holat o'tishi va bog'liq ma'lumotlar. */
const t = i18n.getFixedT("uz", "orders");
const base = {
  id: "e1",
  order_id: "95",
  changed_by: "7",
  changed_by_role: "registrator",
  actor: { name: "Bobur Xolmatov", role: "registrator" },
  created_at: "2026-10-09T08:00:00.000Z",
};
const view = (event: Partial<TrackingEvent>, context?: Parameters<typeof describeTrackingEvent>[3]) =>
  describeTrackingEvent({ ...base, ...event } as TrackingEvent, t as never, null, context);
const sentence = (v: ReturnType<typeof view>) =>
  `${v.sentence.before}${v.roleLabel} ${v.actor}${v.sentence.after}`;

describe("describeTrackingEvent", () => {
  it("⭐ new → received: «Ro'yxatchi Bobur Xolmatov buyurtmani bosh ofisda qabul qildi» (maket)", () => {
    const v = view({ action: "status_change", old_value: { status: "new" }, new_value: { status: "received" } });
    expect(sentence(v)).toBe("Ro'yxatchi Bobur Xolmatov buyurtmani bosh ofisda qabul qildi");
    expect(v.oldStatus).toBe("new");
    expect(v.newStatus).toBe("received");
  });

  it("yaratildi — market o'zi: «Market Chilonzor Market buyurtmani yaratdi», tizim izohi takrorlanmaydi", () => {
    const v = view({
      action: "created",
      changed_by_role: "market",
      actor: { name: "Chilonzor Market", role: "market" },
      old_value: null,
      new_value: { status: "new" },
      description: "Buyurtma yaratildi",
    });
    expect(sentence(v)).toBe("Market Chilonzor Market buyurtmani yaratdi");
    expect(v.note).toBe("");
  });

  it("pochta jo'natildi — pochta va filial nomlari jumlada, qo'shimcha qatorda takrorlanmaydi", () => {
    const v = view({
      action: "status_change",
      old_value: { status: "received" },
      new_value: { status: "on the road", branch_name: "Urgut", post_name: "Pochta №2041" },
    });
    expect(sentence(v)).toBe("Ro'yxatchi Bobur Xolmatov Pochta №2041ni bosh ofisdan Urgut filialiga jo'natdi");
    expect(v.details.map((detail) => detail.value)).not.toContain("Urgut");
  });

  it("⭐ D-05: pochta nomi yo'q — gap o'rtasida kichik harf, filial nomi buyurtmadan (maket `manager-orders-detail`)", () => {
    const v = view(
      { action: "status_change", old_value: { status: "received" }, new_value: { status: "on the road" } },
      { branchName: "Urgut" },
    );
    expect(sentence(v)).toBe("Ro'yxatchi Bobur Xolmatov pochtani bosh ofisdan Urgut filialiga jo'natdi");
  });

  it("⭐ D-04: tizim hodisasi — «Tizim» (inglizcha «System» yoki boshqa odam emas)", () => {
    const v = view({
      action: "status_change",
      changed_by: "0",
      changed_by_role: "system",
      actor: { name: "system", role: "system" },
      old_value: { status: "new" },
      new_value: { status: "received" },
    });
    expect(v.actor).toBe("Tizim");
    expect(v.roleLabel).toBe("Tizim");
    expect(`${v.sentence.before}${v.actor}${v.sentence.after}`).toBe("Tizim buyurtmani bosh ofisda qabul qildi");
  });

  it("D-04: kuryer qaytargan tizim hodisasi joriy foydalanuvchiga (menejer) yozilmaydi", () => {
    const manager = { id: "77", name: "Ravshan Ortiqov", role: "manager", phone_number: "+998901234567" };
    const event = {
      ...base,
      action: "status_change",
      changed_by: "0",
      changed_by_role: "system",
      actor: { name: "system", role: "system" },
      old_value: { status: "on the road" },
      new_value: { status: "waiting" },
    } as TrackingEvent;
    const v = describeTrackingEvent(event, t as never, manager as never);
    expect(v.actor).toBe("Tizim");
    expect(v.details.map((detail) => detail.value)).not.toContain("+998901234567");

    // Hodisaning o'zida kuryer nomi bo'lsa — o'sha (ma'lumot API'dan).
    const withCourier = describeTrackingEvent(
      { ...event, new_value: { status: "waiting", courier_name: "Jasur Tursunov" } } as TrackingEvent,
      t as never,
      manager as never,
    );
    expect(withCourier.actor).toBe("Jasur Tursunov");
    expect(withCourier.roleLabel).toBe("Kuryer");
  });

  it("ismsiz aktyor — rol nomi o'zbekcha («Menejer»), inglizcha «Manager» emas", () => {
    const v = view({ actor: undefined, changed_by_role: "manager", action: "status_change", new_value: { status: "sold" }, old_value: { status: "waiting" } });
    expect(v.actor).toBe("Menejer");
  });

  it("shablonsiz izoh — «Izoh» blokida, jumla faqat aktyor; kuryer telefoni bog'liq ma'lumotda", () => {
    const v = view({
      action: "note",
      changed_by_role: "courier",
      actor: { name: "Jasur", role: "courier", phone_number: "+998901112233" },
      old_value: { status: "waiting" },
      new_value: { status: "waiting" },
      note: "Mijoz telefonni ko'tarmadi",
    });
    expect(sentence(v)).toBe("Kuryer Jasur");
    expect(v.note).toBe("Mijoz telefonni ko'tarmadi");
    expect(v.details).toEqual([{ label: "Telefon", value: "+998901112233", kind: "phone" }]);
  });
});

/**
 * vbu7Wr3o (prod E2E Surxondaryo, 2026-10-26): pochta qabuli yozuvi (`action: "post_received"`), jo'natishda
 * «… filiali filialiga» takrori, metadata kalitlari o'zbekcha (xom «From Holder Type: HQ» emas).
 */
describe("describeTrackingEvent — pochta qabuli va metadata (vbu7Wr3o)", () => {
  const manager = { name: "Ravshan Ortiqov", role: "manager" };

  it("⭐ post_received (filial): «Menejer Ravshan Ortiqov pochtani qabul qildi — <filial>», «kutilmoqda holatiga qaytardi» emas", () => {
    const v = view(
      {
        action: "post_received",
        changed_by: "101",
        changed_by_role: "manager",
        actor: manager,
        from_status: "on the road",
        to_status: "waiting",
        note: "Post received by branch",
        description: "TEST Claude Surxondaryo filiali pochtani qabul qildi",
        metadata: { post_id: "35", branch_name: "TEST Claude Surxondaryo filiali" },
      },
      // Buyurtmaning JORIY filiali (HQ'ga qaytgan) — jumlaga tushmaydi.
      { branchName: "HQ Toshkent" },
    );
    expect(sentence(v)).toBe("Menejer Ravshan Ortiqov pochtani qabul qildi — TEST Claude Surxondaryo filiali");
    expect(sentence(v)).not.toContain("qaytardi");
    expect(v.actionName).toBe("Qabul qilindi");
    expect(v.note).toBe("");
    // Filial nomi jumlada — qo'shimcha qatorda takrorlanmaydi; `post_id` — ichki id, chiqmaydi.
    expect(v.details).toEqual([]);
    expect(v.oldStatus).toBe("on the road");
    expect(v.newStatus).toBe("waiting");
  });

  it("post_received (kuryer): «Kuryer Ali Valiyev pochtani qabul qildi», ism qo'shimcha qatorda takrorlanmaydi", () => {
    const v = view({
      action: "post_received",
      changed_by: "26",
      changed_by_role: "courier",
      actor: { name: "Ali Valiyev", role: "courier" },
      old_value: { status: "on the road" },
      new_value: { status: "waiting" },
      note: "Post received by courier",
      metadata: { post_id: "36", courier_name: "Ali Valiyev" },
    });
    expect(sentence(v)).toBe("Kuryer Ali Valiyev pochtani qabul qildi");
    expect(v.details).toEqual([]);
  });

  it("ru / en: qabul jumlasi tarjimada", async () => {
    await i18n.loadLanguages(["ru", "en"]);
    const event = {
      ...base,
      action: "post_received",
      changed_by_role: "manager",
      actor: manager,
      from_status: "on the road",
      to_status: "waiting",
      metadata: { post_id: "35", branch_name: "Surxondaryo" },
    } as unknown as TrackingEvent;
    const ru = describeTrackingEvent(event, i18n.getFixedT("ru", "orders") as never, null);
    const en = describeTrackingEvent(event, i18n.getFixedT("en", "orders") as never, null);
    expect(`${ru.actor}${ru.sentence.after}`).toBe("Ravshan Ortiqov принял(а) почту — Surxondaryo");
    expect(`${en.actor}${en.sentence.after}`).toBe("Ravshan Ortiqov received the post — Surxondaryo");
  });

  it("eski yozuv (`action: \"waiting\"`, tizim, izohsiz) — avvalgidek «Tizim buyurtmani kutilmoqda holatiga qaytardi»", () => {
    const v = view({
      action: "waiting",
      changed_by: "system",
      changed_by_role: "system",
      actor: { name: "system", role: "system" },
      old_value: { status: "on the road" },
      new_value: { status: "waiting" },
      note: undefined,
    });
    expect(`${v.sentence.before}${v.actor}${v.sentence.after}`).toBe("Tizim buyurtmani kutilmoqda holatiga qaytardi");
  });

  it("⭐ jo'natish: filial nomida «filiali» bor — «… TEST Claude Surxondaryo filialiga jo'natdi» («filiali filialiga» emas)", () => {
    const v = view({
      action: "sent",
      old_value: { status: "received" },
      new_value: { status: "on the road" },
      note: "Post #35 HQ'dan branch #12 ga dispatch qilindi",
      metadata: { post_id: "35", branch_name: "TEST Claude Surxondaryo filiali" },
    });
    expect(sentence(v)).toBe("Ro'yxatchi Bobur Xolmatov pochtani bosh ofisdan TEST Claude Surxondaryo filialiga jo'natdi");
    expect(sentence(v)).not.toMatch(/filiali filialiga/);
  });

  it("jo'natish: oddiy nom («Urgut») — avvalgidek «Urgut filialiga»; izohdagi «dispatch» yo'li ham takrorlamaydi", () => {
    const plain = view({
      action: "sent",
      old_value: { status: "received" },
      new_value: { status: "on the road" },
      metadata: { post_id: "35", branch_name: "Urgut" },
    });
    expect(sentence(plain)).toBe("Ro'yxatchi Bobur Xolmatov pochtani bosh ofisdan Urgut filialiga jo'natdi");

    // Holat o'tishisiz, faqat izoh («dispatch qilindi») bilan kelgan yozuv.
    const viaNote = view({
      action: "sent",
      old_value: { status: "on the road" },
      new_value: { status: "on the road" },
      note: "Post #35 HQ'dan branch #12 ga dispatch qilindi",
      metadata: { branch_name: "Qarshi filiali" },
    });
    expect(sentence(viaNote)).toBe("Ro'yxatchi Bobur Xolmatov pochtani bosh ofisdan Qarshi filialiga jo'natdi");
  });

  it("⭐ metadata kalitlari o'zbekcha, ichki id'lar yashirin (xom «From Holder Type: HQ / Received By: 101 / Source Type: BRANCH» emas)", () => {
    const v = view({
      action: "status_change",
      changed_by_role: "registrator",
      old_value: { status: "cancelled (sent)" },
      new_value: { status: "cancelled (sent)" },
      metadata: {
        from_holder_type: "HQ",
        to_holder_type: "COURIER",
        received_by: "101",
        source_type: "BRANCH",
        source_user_id: "55",
        source_user_role: "manager",
        handover_session_id: "9",
        post_id: "35",
      },
    });
    expect(v.details).toEqual([
      { label: "Kimdan", value: "Bosh ofis" },
      { label: "Kimga", value: "Kuryer" },
      { label: "Jo'natuvchi", value: "Filial" },
      { label: "Jo'natuvchi roli", value: "Menejer" },
    ]);
    const text = v.details.map((detail) => `${detail.label}: ${detail.value}`).join(" / ");
    expect(text).not.toMatch(/Holder Type|Received By|Source Type|101|BRANCH/);
  });

  it("⭐ `source_courier_id` + `source_courier_name` — «Jo'natgan kuryer: …» (prod order 132: xom «Source Courier: …» emas), uz/ru/en", async () => {
    await i18n.loadLanguages(["ru", "en"]);
    // Backend (bekor pochtani qabul qilish yozuvi) metadata'si aynan shu shaklda: id + ism, manba / manzil filiali.
    const event = {
      ...base,
      action: "status_change",
      changed_by_role: "manager",
      actor: manager,
      old_value: { status: "cancelled" },
      new_value: { status: "cancelled (sent)", holder_type: "BRANCH", holder_courier_id: null },
      metadata: {
        canceled_post_id: "41",
        source_type: "COURIER",
        source_user_id: "212",
        source_user_role: "courier",
        source_courier_id: "212",
        source_courier_name: "Ali Valiyev",
        source_branch_id: "12",
        source_branch: "Urgut filiali (UR, ID: 12)",
        destination_branch_id: "12",
        received_by_hq: false,
        received_by: "101",
      },
    } as unknown as TrackingEvent;
    const labels = (lang: "uz" | "ru" | "en") =>
      describeTrackingEvent(event, i18n.getFixedT(lang, "orders") as never, null).details;

    const uz = labels("uz");
    expect(uz).toContainEqual({ label: "Jo'natgan kuryer", value: "Ali Valiyev" });
    expect(uz.filter((detail) => detail.value === "Ali Valiyev")).toHaveLength(1);
    expect(labels("ru")).toContainEqual({ label: "Курьер-отправитель", value: "Ali Valiyev" });
    expect(labels("en")).toContainEqual({ label: "Sending courier", value: "Ali Valiyev" });
    for (const lang of ["uz", "ru"] as const) {
      const text = labels(lang).map((detail) => `${detail.label}: ${detail.value}`).join(" / ");
      expect(text).not.toMatch(/Source|Destination|Courier|Holder|Received By|212|101/);
    }
  });

  it("jo'natuvchi filial — faqat nomi; nomi olinmagan eski yozuvda («branch ID: 6») xom matn chiqmaydi", () => {
    const details = (source_branch: string) =>
      describeTrackingEvent(
        {
          action: "cancelled_post_received",
          changed_by_role: "registrator",
          old_value: { status: "cancelled (sent)" },
          new_value: { status: "cancelled" },
          metadata: { source_type: "BRANCH", source_branch_id: "6", source_branch, received_by_hq: true },
        } as unknown as TrackingEvent,
        i18n.getFixedT("uz", "orders") as never,
        null,
      ).details;

    expect(details("Navoiy filiali (NV, ID: 6)")).toContainEqual({ label: "Qayerdan", value: "Navoiy filiali" });
    expect(JSON.stringify(details("branch ID: 6"))).not.toMatch(/branch|ID/);
  });

  it("`*_courier` / `source_*` id kalitlari ismi bilan kelsa — o'zbekcha yorliq (Jo'natuvchi xodim, Saqlovchi kuryer)", () => {
    const v = view({
      action: "status_change",
      changed_by_role: "registrator",
      old_value: { status: "waiting" },
      new_value: { status: "waiting", holder_courier_id: "77", holder_courier_name: "Vali Aliyev" },
      metadata: { source_user_id: "55", source_user_name: "Ravshan Ortiqov" },
    });
    expect(v.details).toContainEqual({ label: "Jo'natuvchi xodim", value: "Ravshan Ortiqov" });
    expect(v.details).toContainEqual({ label: "Saqlovchi kuryer", value: "Vali Aliyev" });
    expect(v.details.map((detail) => detail.label).join(" ")).not.toMatch(/Source|Holder|Courier|User/);
  });

  it("bekor buyurtmani topshirish usuli (`method`) jumlada — alohida «Method: qr» qatori yo'q", () => {
    const v = view({
      action: "cancelled_market_handover_qr",
      changed_by_role: "manager",
      actor: manager,
      old_value: { status: "cancelled (sent)" },
      new_value: { status: "returned_to_market" },
      metadata: { method: "qr", market_id: "37", branch_name: "Urgut filiali", from_holder_type: "BRANCH" },
    });
    expect(v.details.map((detail) => detail.label)).not.toContain("Method");
    expect(v.details.map((detail) => detail.value)).not.toContain("qr");
  });

  describe("superadmin QR'siz topshirish (staging 2026-12-09: «Admin Reason: other · Admin Comment: …» xom ko'rinardi)", () => {
    const superadmin = { name: "Super Admin", role: "superadmin" };
    // Staging'dagi haqiqiy `cancelled_market_handover_admin` yozuvi metadata'si (order 342).
    const adminEvent = (adminReason: string) =>
      ({
        ...base,
        action: "cancelled_market_handover_admin",
        changed_by_role: "superadmin",
        actor: superadmin,
        old_value: { status: "cancelled" },
        new_value: { status: "returned_to_market" },
        metadata: {
          method: "admin",
          selected: true,
          branch_id: "1",
          market_id: "114",
          branch_name: "HQ Toshkent",
          admin_reason: adminReason,
          admin_comment: "Akt №12",
          admin_override: true,
          from_holder_type: "HQ",
          handover_session_id: "24",
        },
      }) as unknown as TrackingEvent;
    const details = (event: TrackingEvent, lang: "uz" | "ru" | "en") =>
      describeTrackingEvent(event, i18n.getFixedT(lang, "orders") as never, null).details;

    it("⭐ sabab jumlada («— Boshqa sabab»), izoh «Izoh: Akt №12»; xom kalit va kod yo'q — uz/ru/en", async () => {
      await i18n.loadLanguages(["ru", "en"]);
      const event = adminEvent("other");
      const v = describeTrackingEvent(event, t as never, null);
      expect(sentence(v)).toContain("Boshqa sabab");

      const uz = details(event, "uz");
      expect(uz).toContainEqual({ label: "Izoh", value: "Akt №12" });
      // Sabab jumlada bor — alohida «Sabab: Boshqa sabab» qatori takrorlanmaydi.
      expect(uz.map((detail) => detail.label)).not.toContain("Sabab");
      expect(details(event, "ru")).toContainEqual({ label: "Комментарий", value: "Akt №12" });
      expect(details(event, "en")).toContainEqual({ label: "Comment", value: "Akt №12" });
      for (const lang of ["uz", "ru", "en"] as const) {
        const text = details(event, lang)
          .map((detail) => `${detail.label}: ${detail.value}`)
          .join(" / ");
        expect(text).not.toMatch(/Admin|other|true|24/);
      }
    });

    it("noma'lum (eski) sabab kodi yo'qolmaydi — «Sabab: <kod>» qatori", () => {
      const uz = details(adminEvent("legacy_code"), "uz");
      expect(uz).toContainEqual({ label: "Sabab", value: "legacy_code" });
      expect(uz).toContainEqual({ label: "Izoh", value: "Akt №12" });
    });
  });
});

/** Jo'natilgan, hali qabul qilinmagan pochta boshqa filialga o'tkazildi (`post_branch_reassigned`, holat o'zgarmaydi). */
describe("describeTrackingEvent — omborga qaytish metadata'si (ombor e2e 2026-12-16)", () => {
  it("⭐ `warehouse_kind` tarjima qilinadi (xom «Warehouse Kind: REGIONAL» emas), noma'lum kalitlar ko'rsatilmaydi — uz/ru/en", async () => {
    await i18n.loadLanguages(["ru", "en"]);
    const event = (kind: string) =>
      ({
        ...base,
        action: "warehouse_returned",
        changed_by_role: "manager",
        from_status: "cancelled",
        to_status: "returned to market",
        description: "Omborga qaytarildi",
        metadata: { warehouse_id: "3", warehouse_kind: kind, provider_slug: "olcha", replayed: true },
      }) as unknown as TrackingEvent;
    const details = (kind: string, lang: "uz" | "ru" | "en") =>
      describeTrackingEvent(event(kind), i18n.getFixedT(lang, "orders") as never, null).details;

    expect(details("REGIONAL", "uz")).toEqual([{ label: "Ombor turi", value: "Viloyat ombori" }]);
    expect(details("HQ", "uz")).toEqual([{ label: "Ombor turi", value: "Markaziy ombor" }]);
    expect(details("REGIONAL", "ru")).toEqual([{ label: "Тип склада", value: "Региональный склад" }]);
    expect(details("HQ", "en")).toEqual([{ label: "Warehouse type", value: "Central warehouse" }]);
    // Noma'lum tur ham, noma'lum kalitlar ham — xom qator yo'q.
    expect(details("MOBILE", "uz")).toEqual([]);
    for (const lang of ["uz", "ru", "en"] as const) {
      const text = details("REGIONAL", lang).map((detail) => `${detail.label}: ${detail.value}`).join(" / ");
      expect(text).not.toMatch(/Warehouse Kind|REGIONAL|Provider Slug|olcha|Replayed|true/);
    }
  });
});

describe("describeTrackingEvent — pochta boshqa filialga o'tkazildi", () => {
  const admin = { name: "TEST Claude admin", role: "admin" };

  it("«Admin … pochtani boshqa filialga o'tkazdi: A → B», xom «Post Branch Reassigned» emas, izoh takrorlanmaydi", () => {
    const v = view({
      action: "post_branch_reassigned",
      changed_by: "520",
      changed_by_role: "admin",
      actor: admin,
      from_status: "on the road",
      to_status: "on the road",
      note: "Pochta #96 Toshkent shahar Shodiyor aka filialidan Chilonzor filiali (Bahodir) filialiga o'tkazildi",
      metadata: {
        post_id: "96",
        from_branch_id: "10",
        from_branch_name: "Toshkent shahar Shodiyor aka",
        to_branch_id: "11",
        to_branch_name: "Chilonzor filiali (Bahodir)",
      },
    });
    expect(sentence(v)).toBe(
      "Admin TEST Claude admin pochtani boshqa filialga o'tkazdi: Toshkent shahar Shodiyor aka → Chilonzor filiali (Bahodir)",
    );
    expect(v.actionName).toBe("Boshqa filialga o'tkazildi");
    expect(v.note).toBe("");
  });

  it("filial nomlari yo'q eski yozuv — qisqa jumla", () => {
    const v = view({
      action: "post_branch_reassigned",
      changed_by_role: "admin",
      actor: admin,
      from_status: "on the road",
      to_status: "on the road",
      metadata: { post_id: "96" },
    });
    expect(sentence(v)).toBe("Admin TEST Claude admin pochtani boshqa filialga o'tkazdi");
  });
});

/**
 * ZQ5cb1KC: Bosh ofis jo'natishi izlari (holat o'zgarmaydi) — xom «Post Left Behind» / «Post Manual Entry» emas.
 * Backend (BE #1105): `post_left_behind` `{ post_id, reason, reason_label, note }`, `post_unscanned_selected`
 * `{ post_id, reason }`, `post_manual_entry` `{ post_id }`; `note` — sabab nomi / «qo'lda» / superadmin matni.
 */
describe("describeTrackingEvent — Bosh ofis jo'natishida qoldirildi / skansiz / qo'lda (ZQ5cb1KC)", () => {
  const leftBehind = (metadata: Record<string, unknown>, note = "Keyingi qop bilan") =>
    ({
      ...base,
      action: "post_left_behind",
      from_status: "received",
      to_status: "received",
      description: "Pochta #73 jo'natilganda Bosh ofisda qoldirildi: Keyingi qop bilan",
      note,
      metadata,
    }) as unknown as TrackingEvent;

  it("⭐ qoldirildi: «Ro'yxatchi … pochta №73 jo'natilganda buyurtmani Bosh ofisda qoldirdi: Keyingi qop bilan»", () => {
    const v = view(leftBehind({ post_id: "73", reason: "next_bag", reason_label: "Keyingi qop bilan", note: null }));
    expect(sentence(v)).toBe(
      "Ro'yxatchi Bobur Xolmatov pochta №73 jo'natilganda buyurtmani Bosh ofisda qoldirdi: Keyingi qop bilan",
    );
    expect(v.actionName).toBe("Bosh ofisda qoldirildi");
    expect(v.note).toBe("");
  });

  it("«Boshqa» sababi izoh bilan; pochta raqamisiz eski yozuv — qisqa jumla", () => {
    const other = view(leftBehind({ post_id: "73", reason: "other", reason_label: "Boshqa", note: "qop yirtilgan" }));
    expect(sentence(other)).toBe(
      "Ro'yxatchi Bobur Xolmatov pochta №73 jo'natilganda buyurtmani Bosh ofisda qoldirdi: Boshqa — qop yirtilgan",
    );
    const short = view(leftBehind({ reason: "not_found" }));
    expect(sentence(short)).toBe(
      "Ro'yxatchi Bobur Xolmatov pochta jo'natilganda buyurtmani Bosh ofisda qoldirdi: Posilka topilmadi",
    );
  });

  it("superadmin skansiz tanladi — sababi jumlada; QR o'qilmadi — «qo'lda kiritdi»", () => {
    const unscanned = view({
      action: "post_unscanned_selected",
      changed_by_role: "superadmin",
      actor: { name: "Super Admin", role: "superadmin" },
      from_status: "received",
      to_status: "received",
      note: "skaner ishlamayapti",
      metadata: { post_id: "73", reason: "skaner ishlamayapti" },
    });
    expect(sentence(unscanned)).toContain("Super Admin pochta №73 jo'natishida buyurtmani skansiz tanladi: skaner ishlamayapti");
    expect(unscanned.actionName).toBe("Skansiz tanlandi");
    expect(unscanned.note).toBe("");

    const manual = view({
      action: "post_manual_entry",
      from_status: "received",
      to_status: "received",
      note: "qo'lda",
      metadata: { post_id: "73" },
    });
    expect(sentence(manual)).toBe("Ro'yxatchi Bobur Xolmatov QR o'qilmagani uchun EL raqamini qo'lda kiritdi (pochta №73)");
    expect(manual.actionName).toBe("Qo'lda kiritildi");
    expect(manual.note).toBe("");

    // ZQ5cb1KC TC8: Bosh ofis qoldirgan buyurtma filial skanerida qabul qilindi.
    const hqUnscanned = view({
      action: "post_hq_unscanned_received",
      from_status: "on the road",
      to_status: "on the road",
      note: "Bosh ofis skanerlamagan",
      metadata: { post_id: "73", branch_name: "Filial" },
    });
    expect(sentence(hqUnscanned)).toBe(
      "Ro'yxatchi Bobur Xolmatov Bosh ofis skanerlamagan buyurtmani filialda skanerlab qabul qildi (pochta №73)",
    );
    expect(hqUnscanned.actionName).toBe("Bosh ofis skanerlamagan");
    expect(hqUnscanned.note).toBe("");
  });

  it("ru/en — tarjima, xom kalit yoki o'zbekcha sabab emas", async () => {
    await i18n.loadLanguages(["ru", "en"]);
    const event = leftBehind({ post_id: "73", reason: "damaged", reason_label: "Shikastlangan" });
    const inLang = (lang: "ru" | "en") => {
      const v = describeTrackingEvent(event, i18n.getFixedT(lang, "orders") as never, null);
      return { line: `${v.sentence.before}${v.actor}${v.sentence.after}`, action: v.actionName };
    };
    expect(inLang("ru")).toEqual({
      line: "Bobur Xolmatov оставил заказ в головном офисе при отправке почты №73: Повреждена",
      action: "Оставлен в головном офисе",
    });
    expect(inLang("en")).toEqual({
      line: "Bobur Xolmatov left the order at the head office when dispatching post #73: Damaged",
      action: "Left at the head office",
    });
  });
});

/**
 * HQ rad etilgan pochtadagi bekor buyurtmani jo'natgan filialga qaytardi (`cancelled_post_returned`, holat o'zgarmaydi —
 * `cancelled (sent)`): metadata `{ post_id, return_post_id, from_branch: "HQ", to_branch_id, to_branch_name }`.
 */
describe("describeTrackingEvent — HQ bekor buyurtmani filialga qaytardi", () => {
  const event = (metadata: Record<string, unknown>) =>
    view({
      action: "cancelled_post_returned",
      changed_by: "520",
      changed_by_role: "registrator",
      from_status: "cancelled (sent)",
      to_status: "cancelled (sent)",
      description: "HQ bekor qilingan buyurtmani Samarqand filialiga qaytardi",
      metadata,
    });

  it("«Ro'yxatchi … bekor qilingan buyurtmani bosh ofisdan Samarqand filialiga qaytardi», belgi «Filialga qaytarildi», izoh takrorlanmaydi", () => {
    const v = event({ post_id: "2115", return_post_id: "2140", from_branch: "HQ", to_branch_id: "14", to_branch_name: "Samarqand" });
    expect(sentence(v)).toBe("Ro'yxatchi Bobur Xolmatov bekor qilingan buyurtmani bosh ofisdan Samarqand filialiga qaytardi");
    expect(v.actionName).toBe("Filialga qaytarildi");
    expect(v.note).toBe("");
    expect(v.oldStatus).toBe("cancelled (sent)");
    expect(v.newStatus).toBe("cancelled (sent)");
    // Jumladagi bosh ofis va filial nomi alohida qator bo'lib takrorlanmaydi (xom «HQ» ham chiqmaydi).
    expect(v.details.map((detail) => detail.value)).not.toContain("HQ");
    expect(v.details.map((detail) => detail.value)).not.toContain("Bosh ofis");
    expect(v.details.map((detail) => detail.value)).not.toContain("Samarqand");
  });

  it("nomida «filial» bor — «… filiali filialiga» emas", () => {
    const v = event({ post_id: "2115", to_branch_id: "14", to_branch_name: "Samarqand filiali (SM, ID: 14)" });
    expect(sentence(v)).toBe("Ro'yxatchi Bobur Xolmatov bekor qilingan buyurtmani bosh ofisdan Samarqand filialiga qaytardi");
  });

  it("filial nomi yo'q — qisqa jumla", () => {
    const v = event({ post_id: "2115" });
    expect(sentence(v)).toBe("Ro'yxatchi Bobur Xolmatov bekor qilingan buyurtmani bosh ofisdan jo'natgan filialga qaytardi");
  });
});

/**
 * Kuryer jo'natilgan pochtadagi buyurtma kelmaganini bildirdi — qaytarish so'rovi (`courier_return_requested`, holat
 * o'zgarmaydi — `on the road`); metadata `{ post_id }`.
 */
describe("describeTrackingEvent — kuryer «kelmagan» qaytarish so'rovi", () => {
  const courier = { name: "Jasur Tursunov", role: "courier" };

  it("«Kuryer … buyurtma kelmaganini bildirdi — qaytarish so'rovi yuborildi», belgi, backend izohi takrorlanmaydi", () => {
    const v = view({
      action: "courier_return_requested",
      changed_by: "500",
      changed_by_role: "courier",
      actor: courier,
      from_status: "on the road",
      to_status: "on the road",
      description: "Kuryer buyurtma kelmaganini bildirdi — qaytarish so'rovi yuborildi",
      metadata: { post_id: "96" },
    });
    expect(sentence(v)).toBe("Kuryer Jasur Tursunov buyurtma kelmaganini bildirdi — qaytarish so'rovi yuborildi");
    expect(v.actionName).toBe("Kelmagan — qaytarish so'raldi");
    expect(v.note).toBe("");
    expect(v.oldStatus).toBe("on the road");
    expect(v.newStatus).toBe("on the road");
  });

  it("ru va en: xom «Courier Return Requested» emas", () => {
    const event = {
      ...base,
      action: "courier_return_requested",
      changed_by_role: "courier",
      actor: courier,
      from_status: "on the road",
      to_status: "on the road",
    } as TrackingEvent;
    const ru = describeTrackingEvent(event, i18n.getFixedT("ru", "orders") as never, null);
    const en = describeTrackingEvent(event, i18n.getFixedT("en", "orders") as never, null);
    expect(ru.actionName).toBe("Не пришёл — запрошен возврат");
    expect(en.actionName).toBe("Not arrived — return requested");
    expect(en.sentence.after).toBe(" reported the order did not arrive — a return request was sent");
  });
});

/**
 * 2026-12-04 (ega talabi): «topilmagan» buyurtma kuryerda «Kutilmoqda» qoladi — so'rov `on the road → waiting`
 * (`metadata.source`: `not_arrived` | `post_receive`), natijasi alohida qator (holat o'zgarmaydi).
 */
describe("describeTrackingEvent — kuryerdagi qaytarish so'rovi (2026-12-04)", () => {
  const courier = { name: "Jasur Tursunov", role: "courier" };
  const admin = { name: "Ali Valiyev", role: "admin" };

  it("«kelmagan» → kutilmoqda: kuryerda qoldi", () => {
    const v = view({
      action: "courier_return_requested",
      changed_by_role: "courier",
      actor: courier,
      from_status: "on the road",
      to_status: "waiting",
      metadata: { post_id: "96", source: "not_arrived" },
    });
    expect(sentence(v)).toBe(
      "Kuryer Jasur Tursunov buyurtma kelmaganini bildirdi — qaytarish so'rovi yuborildi, buyurtma kuryerda «Kutilmoqda» qoldi",
    );
    expect(v.actionName).toBe("Kelmagan — qaytarish so'raldi");
    expect(v.note).toBe("");
  });

  it("pochta qabulida topilmagan (`source: post_receive`)", () => {
    const v = view({
      action: "courier_return_requested",
      changed_by_role: "courier",
      actor: courier,
      from_status: "on the road",
      to_status: "waiting",
      description: "Pochta qabul qilindi, bu buyurtma pochtada topilmadi — …",
      metadata: { post_id: "96", source: "post_receive" },
    });
    expect(sentence(v)).toBe(
      "Kuryer Jasur Tursunov pochtani qabul qildi — bu buyurtma pochtada topilmadi, qaytarish so'rovi yuborildi; buyurtma kuryerda «Kutilmoqda» qoldi",
    );
    expect(v.note).toBe("");
  });

  it.each([
    ["courier_return_withdrawn", courier, "Topildi — qaytarish so'rovi bekor", "buyurtmani topdi — qaytarish so'rovi bekor qilindi"],
    [
      "return_request_approved",
      admin,
      "Qaytarish so'rovi tasdiqlandi",
      "qaytarish so'rovini tasdiqladi — buyurtma kuryerdan omborga olindi",
    ],
    ["return_request_rejected", admin, "Qaytarish so'rovi rad etildi", "qaytarish so'rovini rad etdi — buyurtma kuryerda qoldi"],
  ])("%s — yorliq va jumla, backend izohi takrorlanmaydi", (action, actor, label, tail) => {
    const v = view({
      action,
      changed_by_role: actor.role,
      actor,
      from_status: "waiting",
      to_status: "waiting",
      description: "backend izohi",
      old_value: { return_requested: true },
      new_value: { return_requested: false },
      metadata: { post_id: "96" },
    });
    expect(v.actionName).toBe(label);
    expect(sentence(v)).toContain(`${actor.name} ${tail}`);
    expect(v.note).toBe("");
  });

  it("ru va en: xom action nomi emas", () => {
    for (const action of ["courier_return_withdrawn", "return_request_approved", "return_request_rejected"]) {
      const event = { ...base, action, actor: admin, from_status: "waiting", to_status: "waiting" } as TrackingEvent;
      const ru = describeTrackingEvent(event, i18n.getFixedT("ru", "orders") as never, null);
      const en = describeTrackingEvent(event, i18n.getFixedT("en", "orders") as never, null);
      expect(ru.actionName).not.toMatch(/Return|return_/);
      expect(en.actionName).not.toMatch(/_/);
    }
  });
});

/**
 * Filial menejeri o'z filialiga jo'natilgan o'tkazma pochtasidagi buyurtma kelmaganini bildirdi (`branch_return_requested`,
 * ega qarori 2026-11-04; holat o'zgarmaydi — `on the road`): kuryer yozuvidan alohida yorliq — kim bildirgani ko'rinsin.
 */
describe("describeTrackingEvent — filial menejeri «kelmagan» qaytarish so'rovi", () => {
  const manager = { name: "Dilnoza Karimova", role: "manager" };
  const event = {
    ...base,
    action: "branch_return_requested",
    changed_by: "522",
    changed_by_role: "manager",
    actor: manager,
    from_status: "on the road",
    to_status: "on the road",
  } as TrackingEvent;

  it("«Menejer … buyurtma filialga kelmaganini bildirdi — …», belgi, backend izohi takrorlanmaydi", () => {
    const v = view({
      ...event,
      description: "Filial menejeri buyurtma filialga kelmaganini bildirdi — qaytarish so'rovi yuborildi",
      metadata: { post_id: "96", branch_id: "11" },
    });
    expect(sentence(v)).toBe(
      "Menejer Dilnoza Karimova buyurtma filialga kelmaganini bildirdi — qaytarish so'rovi yuborildi",
    );
    expect(v.actionName).toBe("Filialga kelmagan — qaytarish so'raldi");
    expect(v.note).toBe("");
    expect(v.oldStatus).toBe("on the road");
    expect(v.newStatus).toBe("on the road");
    // Kuryer yozuvi bilan aralashmaydi.
    expect(view({ ...event, action: "courier_return_requested" }).actionName).toBe("Kelmagan — qaytarish so'raldi");
  });

  it("ru va en: xom «Branch Return Requested» emas", () => {
    const ru = describeTrackingEvent(event, i18n.getFixedT("ru", "orders") as never, null);
    const en = describeTrackingEvent(event, i18n.getFixedT("en", "orders") as never, null);
    expect(ru.actionName).toBe("Не пришёл в филиал — запрошен возврат");
    expect(ru.sentence.after).toBe(" сообщил(а): заказ не пришёл в филиал — отправлен запрос на возврат");
    expect(en.actionName).toBe("Not arrived at branch — return requested");
    expect(en.sentence.after).toBe(" reported the order did not arrive at the branch — a return request was sent");
  });
});

/** 2026-11-16: operatori yo'q buyurtmaga keyin operator biriktirildi (`operator_assigned`, holat o'zgarmaydi). */
describe("describeTrackingEvent — operator biriktirildi", () => {
  it("belgi «Operator biriktirildi», xom «Operator Assigned» emas", () => {
    const v = view({
      action: "operator_assigned",
      changed_by_role: "admin",
      actor: { name: "TEST Claude admin", role: "admin" },
      from_status: "new",
      to_status: "new",
      note: "Operator biriktirildi: Aziza Karimova",
    });
    expect(v.actionName).toBe("Operator biriktirildi");
    expect(v.actionName).not.toMatch(/Assigned/);
  });

  it("⭐ sotilgan buyurtmada ham «… operator biriktirdi: ism», «sotdi» emas; izoh takrorlanmaydi", () => {
    const v = view({
      action: "operator_assigned",
      changed_by_role: "superadmin",
      actor: { name: "Super Admin", role: "superadmin" },
      from_status: "sold",
      to_status: "sold",
      old_value: { operator_id: null, operator: null },
      new_value: { operator_id: "432", operator: "Aziza Karimova" },
      note: "Operator biriktirildi: Aziza Karimova",
    });
    expect(sentence(v)).toBe("Superadmin Super Admin buyurtmaga operator biriktirdi: Aziza Karimova");
    expect(v.note).toBe("");
  });

  it("ismsiz eski yozuv — qisqa jumla", () => {
    const v = view({ action: "operator_assigned", from_status: "new", to_status: "new" });
    expect(sentence(v)).toBe("Ro'yxatchi Bobur Xolmatov buyurtmaga operator biriktirdi");
  });
});

/**
 * COURIER-SCAN (ega, 2026-11-17): kuryer skani = qabul — `courier_scan_received` («… buyurtmani skan bilan oldi»,
 * «pochtani qabul qildi» emas) va o'tkazma pochtasidan olishda `branch_post_received_by_courier_scan`.
 */
describe("describeTrackingEvent — kuryer skani (COURIER-SCAN)", () => {
  const courier = { name: "Ali Valiyev", role: "courier" };

  it("⭐ courier_scan_received (on the road → waiting): «Kuryer Ali Valiyev buyurtmani skan bilan oldi»", () => {
    const v = view({
      action: "courier_scan_received",
      changed_by: "44",
      changed_by_role: "courier",
      actor: courier,
      from_status: "on the road",
      to_status: "waiting",
      note: "Order skan orqali courierga biriktirildi",
      description: "Kuryer Ali Valiyev skan bilan oldi",
      metadata: { post_id: "77", courier_name: "Ali Valiyev" },
    });
    expect(sentence(v)).toBe("Kuryer Ali Valiyev buyurtmani skan bilan oldi");
    expect(sentence(v)).not.toContain("pochtani qabul qildi");
    expect(v.actionName).toBe("Kuryer skan bilan oldi");
    expect(v.note).toBe("");
    expect(v.details).toEqual([]);
  });

  it("filial qabul qilgan buyurtma (waiting → waiting, kuryer almashdi) — xuddi shu jumla", () => {
    const v = view({
      action: "courier_scan_received",
      changed_by: "44",
      changed_by_role: "courier",
      actor: courier,
      from_status: "waiting",
      to_status: "waiting",
      old_value: { courier_id: null },
      new_value: { courier_id: "44" },
      metadata: { post_id: "77", courier_name: "Ali Valiyev" },
    });
    expect(sentence(v)).toBe("Kuryer Ali Valiyev buyurtmani skan bilan oldi");
  });

  it("⭐ branch_post_received_by_courier_scan: «Kuryer Ali Valiyev skani bilan buyurtma filialga qabul qilindi — <filial>»", () => {
    const v = view(
      {
        action: "branch_post_received_by_courier_scan",
        changed_by: "44",
        changed_by_role: "courier",
        actor: courier,
        from_status: "on the road",
        to_status: "waiting",
        metadata: { post_id: "42", branch_name: "Andijon filiali", courier_name: "Ali Valiyev" },
      },
      { branchName: "HQ Toshkent" },
    );
    expect(sentence(v)).toBe("Kuryer Ali Valiyev skani bilan buyurtma filialga qabul qilindi — Andijon filiali");
    expect(v.actionName).toBe("Filialga qabul (kuryer skani)");
    expect(v.details).toEqual([]);
  });

  it("migratsiya 240 (tizim nomidan, kuryer nomisiz) — «Tizim … «Kutilmoqda» holatiga o'tkazdi», «skan bilan oldi» emas", () => {
    const v = view({
      action: "courier_scan_received",
      changed_by: "system",
      changed_by_role: "system",
      actor: { name: "system", role: "system" },
      from_status: "on the road",
      to_status: "waiting",
      description: "Kuryer skan bilan olgan buyurtma «Kutilmoqda» holatiga o'tkazildi (skan = qabul)",
      metadata: { post_id: "77", courier_id: "44", source: "courier_scan_accepts_migration" },
    });
    const text = `${v.sentence.before}${v.actor}${v.sentence.after}`;
    expect(text).toBe("Tizim kuryer skan bilan olgan buyurtmani «Kutilmoqda» holatiga o'tkazdi");
    expect(text).not.toContain("skan bilan oldi");
  });

  it("ru / en: kuryer skani jumlasi tarjimada", async () => {
    await i18n.loadLanguages(["ru", "en"]);
    const event = {
      ...base,
      action: "courier_scan_received",
      changed_by_role: "courier",
      actor: courier,
      from_status: "on the road",
      to_status: "waiting",
      metadata: { post_id: "77", courier_name: "Ali Valiyev" },
    } as unknown as TrackingEvent;
    const ru = describeTrackingEvent(event, i18n.getFixedT("ru", "orders") as never, null);
    const en = describeTrackingEvent(event, i18n.getFixedT("en", "orders") as never, null);
    expect(`${ru.actor}${ru.sentence.after}`).toBe("Ali Valiyev взял(а) заказ сканированием");
    expect(`${en.actor}${en.sentence.after}`).toBe("Ali Valiyev took the order by scan");
  });
});

/**
 * Ega 2026-12-20 (BeePost kabi): bekor pochtada qabul qilinmagan buyurtma jo'natuvchining bekorlariga qaytdi
 * (`cancelled_post_unreceived`, `cancelled (sent)` → `cancelled`).
 */
describe("describeTrackingEvent — bekor pochtada qabul qilinmadi", () => {
  const event = (metadata: Record<string, unknown>) =>
    view({
      action: "cancelled_post_unreceived",
      changed_by: "520",
      changed_by_role: "registrator",
      from_status: "cancelled (sent)",
      to_status: "cancelled",
      description: "Bosh ofis bekor pochtada qabul qilmadi — buyurtma kuryerga (Alisher) qaytdi",
      metadata: { canceled_post_id: "2476", by_hq: true, ...metadata },
    });

  it("⭐ kuryerga: kim, qaysi pochtada, kimga qaytgani; «qabul qilindi» deyilmaydi, izoh takrorlanmaydi", () => {
    const v = event({ returned_to: "COURIER", courier_id: "7", courier_name: "Alisher" });
    expect(sentence(v)).toBe(
      "Ro'yxatchi Bobur Xolmatov bekor pochtada №2476 buyurtmani qabul qilmadi — kuryerga (Alisher) qaytdi",
    );
    expect(v.actionName).toBe("Pochtada qabul qilinmadi");
    expect(v.note).toBe("");
  });

  it("filialga; nomlar yo'q bo'lsa ham jumla to'liq", () => {
    expect(sentence(event({ returned_to: "BRANCH", to_branch_name: "Navoiy filiali" }))).toContain(
      "jo'natgan filialga (Navoiy filiali) qaytdi",
    );
    expect(sentence(event({ canceled_post_id: null, returned_to: "COURIER" }))).toBe(
      "Ro'yxatchi Bobur Xolmatov bekor pochtada buyurtmani qabul qilmadi — kuryerga qaytdi",
    );
  });
});

/**
 * Universal qabul (pochtasiz, `cancelled_hq_scan_received`, holat o'zgarmaydi — `cancelled`). Staging 2026-12-22:
 * oldin tanilmasdi — «buyurtmani bekor qildi» jumlasi va xom «Cancelled Hq Scan Received» belgisi chiqardi.
 */
describe("describeTrackingEvent — universal qabul (skaner, pochtasiz)", () => {
  const event = (metadata: Record<string, unknown>) =>
    view({
      action: "cancelled_hq_scan_received",
      changed_by: "520",
      changed_by_role: "registrator",
      from_status: "cancelled",
      to_status: "cancelled",
      description: "Bosh ofis bekor qilingan buyurtmani kuryerdan skaner bilan qabul qildi (Alisher)",
      note: null,
      metadata: { received_by_hq: true, via: "hq_scan", ...metadata },
    });

  it("⭐ kuryerdan: kim, kimdan; «bekor qildi» emas, belgi tarjima qilingan", () => {
    const v = event({ source_type: "COURIER", source_courier_id: "7", source_courier: "Alisher" });
    expect(sentence(v)).toBe("Ro'yxatchi Bobur Xolmatov bekor buyurtmani kuryerdan (Alisher) skaner bilan bosh ofisga qabul qildi");
    expect(sentence(v)).not.toContain("bekor qildi");
    expect(v.actionName).toBe("Skaner bilan qabul qilindi");
  });

  it("filialdan: filial yorlig'i tozalanadi; nom yo'q bo'lsa ham jumla to'liq", () => {
    expect(sentence(event({ source_type: "BRANCH", source_branch: "Navoiy filiali (NV, ID: 12)" }))).toBe(
      "Ro'yxatchi Bobur Xolmatov bekor buyurtmani filialdan (Navoiy filiali) skaner bilan bosh ofisga qabul qildi",
    );
    expect(sentence(event({ source_type: "COURIER", source_courier: null }))).toBe(
      "Ro'yxatchi Bobur Xolmatov bekor buyurtmani kuryerdan skaner bilan bosh ofisga qabul qildi",
    );
  });
});
