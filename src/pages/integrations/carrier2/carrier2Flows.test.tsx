import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import { Route, Routes, useLocation } from "react-router-dom";
import { renderWithProviders } from "../../../test/test-utils";

/**
 * 2-XIL YETKAZUVCHI — asosiy oqimlar (maketlar `*-integrations-carrier2-new`, `*-carrier2-detail`): shablon tanlash
 * maydonlarni o'zgartiradi, yaratilgach webhook sekreti BIR MARTA ko'rinadi («nusxaladim» belgisisiz yopilmaydi),
 * yiqilgan posilkalar qayta yuboriladi. `notify` / `confirm` mock qilinmaydi — haqiqiy UI.
 */

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));

vi.mock("../../../shared/api/api", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../shared/api/api")>();
  return { ...original, api: { ...original.api, get: mocks.get, post: mocks.post, patch: mocks.patch } };
});

import Carrier2NewPage from "./Carrier2NewPage";
import { DispatchFailedShipments } from "./DispatchFailedShipments";

const httpError = (status: number, message: string) => {
  const error = new AxiosError("Request failed");
  error.response = {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { statusCode: status, message },
  };
  return error;
};

const SUPERADMIN = { role: { id: "1", role: "superadmin", region: null, name: "SA" } } as never;

const Where = () => {
  const { pathname } = useLocation();
  return <p>{`Sahifa ${pathname}`}</p>;
};

const openForm = () =>
  renderWithProviders(
    <Routes>
      <Route path="/integrations/carriers/new" element={<Carrier2NewPage />} />
      <Route path="*" element={<Where />} />
    </Routes>,
    { route: "/integrations/carriers/new", preloadedState: SUPERADMIN },
  );

beforeEach(() => {
  mocks.get.mockReset();
  mocks.post.mockReset();
  mocks.patch.mockReset();
  mocks.get.mockImplementation((url: string) => {
    if (url === "branches/hq") return Promise.resolve({ data: { data: { id: "1", name: "Toshkent HQ" } } });
    return Promise.resolve({ data: { data: [] } });
  });
});

describe("2-xil yetkazuvchi — yaratish formasi", () => {
  it("LDG (sukut): tenant maydoni bor, API manzili shablondan; «Elchi standarti» — kompaniya manzili, tenant yo'q, lug'at almashadi", async () => {
    const user = userEvent.setup();
    openForm();

    expect(await screen.findByRole("textbox", { name: /Tenant domeni/ })).toBeInTheDocument();
    const ldgUrl = screen.getByRole("textbox", { name: /API manzili/ });
    expect(ldgUrl).toHaveValue("https://api.fcargo.uz/api/client/v1");
    expect(ldgUrl).toHaveAttribute("readonly");
    expect(screen.getByDisplayValue("CREATED, NEW")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Elchi standarti/ }));

    expect(screen.queryByRole("textbox", { name: /Tenant domeni/ })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /API manzili/ })).not.toHaveAttribute("readonly");
    expect(screen.queryByDisplayValue("CREATED, NEW")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("accepted")).toBeInTheDocument();
  });

  it("«Boshqa API» — eski kengaytirilgan usta", async () => {
    const user = userEvent.setup();
    openForm();
    await user.click(await screen.findByRole("button", { name: /Boshqa API/ }));
    expect(await screen.findByText("Sahifa /integrations/new/carrier")).toBeInTheDocument();
  });

  it("yaratilgach webhook sekreti BIR MARTA ko'rinadi: belgisiz yopilmaydi, so'ng ulanish sahifasi", async () => {
    const user = userEvent.setup();
    mocks.post.mockResolvedValue({
      data: {
        statusCode: 201,
        data: {
          id: "21",
          name: "Shahar Ekspress",
          slug: "shahar-ekspress",
          inbound_webhook_url: "https://api.elchipochta.uz/webhooks/shahar-ekspress",
          webhook_secret: "whsec_ONE_TIME_123",
        },
      },
    });
    openForm();

    await user.click(await screen.findByRole("button", { name: /Elchi standarti/ }));
    await user.type(screen.getByRole("textbox", { name: /^Nomi/ }), "Shahar Ekspress");
    await user.type(screen.getByRole("textbox", { name: /API manzili/ }), "https://api.shahar.uz");
    await user.type(screen.getByLabelText(/API kalit/), "secret-key-1");
    await user.type(screen.getByRole("textbox", { name: /^Ism/ }), "Elchi Pochta");
    const phones = screen.getAllByRole("textbox", { name: /^Telefon/ });
    await user.type(phones[0], "712000000");
    await user.type(phones[1], "971234567");
    await user.type(screen.getByRole("textbox", { name: /^Uyga/ }), "28000");
    await user.type(screen.getByRole("textbox", { name: /^Markazga/ }), "22000");
    await user.click(screen.getByRole("button", { name: "Yaratish" }));

    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1));
    const [url, payload] = mocks.post.mock.calls[0];
    expect(url).toBe("integrations");
    expect(payload).toMatchObject({
      name: "Shahar Ekspress",
      role: "carrier",
      base_url: "https://api.shahar.uz",
      api_key: "secret-key-1",
      dispatch_config: { template: "elchi_standard", sender: { name: "Elchi Pochta", phone: "+998712000000" } },
      courier: { phone: "+998971234567", tariff_home: 28000, tariff_center: 22000 },
    });
    expect(payload.dispatch_config).not.toHaveProperty("tenant_domain");
    expect(payload.inbound_status_mapping.delivered).toEqual({ status: "sold", action: "sell" });

    const dialog = await screen.findByRole("dialog", { name: "«Shahar Ekspress» yaratildi" });
    expect(within(dialog).getByDisplayValue("whsec_ONE_TIME_123")).toBeInTheDocument();
    expect(within(dialog).getByText("https://api.elchipochta.uz/webhooks/shahar-ekspress")).toBeInTheDocument();
    const done = within(dialog).getByRole("button", { name: "Yakunlash" });
    expect(done).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "«Shahar Ekspress» yaratildi" })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("checkbox", { name: /nusxaladim/ }));
    await user.click(done);
    expect(await screen.findByText("Sahifa /integrations/connections/integration-21")).toBeInTheDocument();
    // Sekret boshqa joyda qolmagan.
    expect(screen.queryByText(/whsec_ONE_TIME_123/)).not.toBeInTheDocument();
  });

  it("server rad etsa — sababi forma tepasida, oyna ochilmaydi", async () => {
    const user = userEvent.setup();
    mocks.post.mockRejectedValue(httpError(409, 'Bu kuryer "FCargo" ulanishiga bog\'langan'));
    openForm();
    await user.click(await screen.findByRole("button", { name: /Elchi standarti/ }));
    await user.type(screen.getByRole("textbox", { name: /^Nomi/ }), "X");
    await user.type(screen.getByRole("textbox", { name: /API manzili/ }), "https://api.x.uz");
    await user.type(screen.getByLabelText(/API kalit/), "k");
    await user.type(screen.getByRole("textbox", { name: /^Ism/ }), "Elchi");
    const phones = screen.getAllByRole("textbox", { name: /^Telefon/ });
    await user.type(phones[0], "712000000");
    await user.type(phones[1], "971234567");
    await user.type(screen.getByRole("textbox", { name: /^Uyga/ }), "1");
    await user.type(screen.getByRole("textbox", { name: /^Markazga/ }), "1");
    await user.click(screen.getByRole("button", { name: "Yaratish" }));
    expect(await screen.findByText(/ulanishiga bog'langan/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("majburiy maydonlar bo'sh — so'rov ketmaydi, xato ko'rinadi", async () => {
    const user = userEvent.setup();
    openForm();
    await user.click(await screen.findByRole("button", { name: "Yaratish" }));
    expect(await screen.findByText(/Ba'zi maydonlar to'ldirilmagan/)).toBeInTheDocument();
    expect(mocks.post).not.toHaveBeenCalled();
  });
});

describe("2-xil yetkazuvchi — yuborilmagan posilkalar", () => {
  const FAILED = {
    items: [
      {
        id: 1,
        order_id: "58501",
        integration_id: "21",
        provider_slug: "fcargo",
        external_ref: null,
        tracking_number: null,
        provider_status: null,
        internal_status: "on the road",
        status_changed_at: "2026-12-06T08:00:00.000Z",
        send_attempts: 3,
        last_error: "LDG: receiver.phone noto'g'ri",
        order: { id: "58501", order_number: "58501" },
      },
    ],
    pagination: { total: 1, page: 1, limit: 20 },
  };

  it("«Qayta yuborish» — POST shipments/retry (order_ids), 409 o'chiq ulanish — tushunarli xabar", async () => {
    const user = userEvent.setup();
    mocks.get.mockResolvedValue({ data: { data: FAILED } });
    mocks.post.mockResolvedValueOnce({ data: { data: { dispatch: 1, cancel: 0 } } });
    renderWithProviders(<DispatchFailedShipments integrationId="21" isActive />, { preloadedState: SUPERADMIN });

    expect(await screen.findByText("LDG: receiver.phone noto'g'ri")).toBeInTheDocument();
    const rowRetry = screen.getAllByRole("button", { name: "Qayta yuborish" })[0];
    await user.click(rowRetry);
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("integrations/21/shipments/retry", { order_ids: ["58501"] }),
    );
    expect(await screen.findByText("1 ta posilka qayta navbatga qo'yildi")).toBeInTheDocument();

    mocks.post.mockRejectedValueOnce(httpError(409, "Ulanish o'chiq — avval ulanishni yoqing"));
    await user.click(screen.getByRole("button", { name: /Hammasini qayta yuborish/ }));
    await waitFor(() => expect(mocks.post).toHaveBeenLastCalledWith("integrations/21/shipments/retry", {}));
    expect(await screen.findByText("Qayta yuborib bo'lmadi")).toBeInTheDocument();
  });
});
