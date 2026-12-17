import { screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { renderWithProviders } from "../../../test/test-utils";
import { CancelledOrdersTable } from "./ui/CancelledOrdersTable";

/**
 * Ega 2026-12-18 (Dilshod): «Qabul va yaratish → Bekor qilinganlar → Kutilmoqda → market» jadvalida buyurtma raqami
 * ostidagi sana — yaratilgan vaqt emas, bekor tovar shu joyda (Bosh ofisda) QABUL QILINGAN vaqt
 * (`cancel_return.received_at`), yorlig'i bilan. Noma'lum bo'lsa «—» (yaratilgan vaqt qo'yilmaydi). Market roli
 * ro'yxati (`variant="market"`) o'zgarmaydi — yaratilgan vaqt.
 */

beforeAll(async () => {
  await i18n.changeLanguage("uz");
});

afterEach(() => {
  vi.restoreAllMocks();
});

const mockViewport = (phone: boolean) =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: phone && query.includes("max-width: 767px"),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as unknown as MediaQueryList,
  );

const CREATED = "2026-12-15T14:53:17.617Z";
const RECEIVED = "2026-12-17T14:38:52.940Z";

const order = (id: string, receivedAt: string | null) => ({
  id,
  status: "cancelled",
  where_deliver: "center",
  total_price: 228000,
  createdAt: CREATED,
  updatedAt: CREATED,
  customer: { id: `c${id}`, name: `Mijoz ${id}`, phone_number: "+998977065000" },
  district: { id: "5", name: "Yunusobod" },
  items: [],
  cancel_return: {
    stage: "hq",
    place_type: "HQ",
    place_id: "1",
    place_name: "Bosh ofis (Toshkent)",
    received_at: receivedAt,
    sent_at: null,
    handed_over_at: null,
    handover_method: null,
  },
});

const fmt = (value: string) => formatDateTimeLocalized(value, { language: "uz" });

const renderHandover = (rows: unknown[]) =>
  renderWithProviders(
    <CancelledOrdersTable
      variant="handover"
      rows={rows as never}
      label="Bekor qilingan buyurtmalar"
      isHanding={() => false}
      canManualSelect={false}
      onManualSelect={vi.fn()}
    />,
  );

describe("bekor qilinganlarni topshirish jadvali: sana — qabul qilingan vaqt", () => {
  it("desktop: «Buyurtma» katagida «Qabul qilingan: …», yaratilgan vaqt yo'q", () => {
    mockViewport(false);
    renderHandover([order("17576", RECEIVED)]);
    const table = screen.getByRole("table");
    expect(within(table).getByText(`Qabul qilingan: ${fmt(RECEIVED)}`)).toBeInTheDocument();
    expect(within(table).queryByText(fmt(CREATED))).toBeNull();
  });

  it("telefon kartasi: «№ · tuman · Qabul qilingan: …»", () => {
    mockViewport(true);
    renderHandover([order("17576", RECEIVED)]);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText(`Qabul qilingan: ${fmt(RECEIVED)}`)).toBeInTheDocument();
    expect(screen.queryByText(fmt(CREATED))).toBeNull();
  });

  it("qabul vaqti noma'lum — «Qabul qilingan: —» (boshqa sana qo'yilmaydi)", () => {
    mockViewport(false);
    renderHandover([order("1", null)]);
    expect(screen.getByText("Qabul qilingan: —")).toBeInTheDocument();
    expect(screen.queryByText(fmt(CREATED))).toBeNull();
  });

  it("ru / en yorliqlari", async () => {
    mockViewport(false);
    await i18n.changeLanguage("ru");
    const ru = renderHandover([order("2", RECEIVED)]);
    expect(screen.getByText(`Принят: ${formatDateTimeLocalized(RECEIVED, { language: "ru" })}`)).toBeInTheDocument();
    ru.unmount();
    await i18n.changeLanguage("en");
    renderHandover([order("3", RECEIVED)]);
    expect(screen.getByText(`Received: ${formatDateTimeLocalized(RECEIVED, { language: "en" })}`)).toBeInTheDocument();
    await i18n.changeLanguage("uz");
  });

  it("market roli ro'yxati o'zgarmagan: yaratilgan vaqt, yorliqsiz", () => {
    mockViewport(false);
    renderWithProviders(
      <CancelledOrdersTable
        variant="market"
        rows={[order("21", RECEIVED)] as never}
        label="Bekor qilinganlar"
        sort={null}
        onSortChange={vi.fn()}
      />,
    );
    expect(screen.getByText(fmt(CREATED))).toBeInTheDocument();
    expect(screen.queryByText(/Qabul qilingan:/)).toBeNull();
  });
});
