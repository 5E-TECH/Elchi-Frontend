import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../test/test-utils";
import { CONNECTION_TYPES, fieldsInGroup } from "../connections";
import type { Connection } from "../useConnections";

/**
 * P0-3 (ega 2026-12-09, «(a) Rizo'ga chegara yo'q»): hamkor Sozlamalarida «Kunlik chegaraga bo'ysunmaydi»
 * katagi. Yoqilsa PATCH `admin/partners/:id` ga `intake_cutoff_exempt: true` ketadi (BE #889); o'zgarmasa
 * umuman yuborilmaydi — boshqa maydonni saqlash belgini jimgina o'zgartirmaydi.
 */

const mocks = vi.hoisted(() => ({ patch: vi.fn() }));

vi.mock("../../../shared/api/api", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../shared/api/api")>();
  return { ...original, api: { ...original.api, patch: mocks.patch, get: vi.fn(() => Promise.resolve({ data: {} })) } };
});

import ConnectionSettings from "./ConnectionSettings";

const partnerFields = CONNECTION_TYPES.find((t) => t.kind === "partner")?.fields ?? [];

const partner = (raw: Record<string, unknown>) =>
  ({
    uid: "partner:7",
    kind: "partner",
    id: "7",
    name: "Rizo",
    is_active: true,
    subtitle: "",
    raw: { id: "7", name: "Rizo", webhook_url: "https://rizo.example.com/api/v1/elchi/webhook", ...raw },
  }) as unknown as Connection;

const LABEL = "Kunlik chegaraga bo'ysunmaydi";

describe("ConnectionSettings — kunlik chegaraga bo'ysunmaydi (P0-3)", () => {
  beforeEach(() => {
    mocks.patch.mockReset();
    mocks.patch.mockResolvedValue({ data: { statusCode: 200, data: {} } });
  });

  it("hamkor maydonlarida bor — oddiy «connection» guruhida (Sozlamalar tabida ko'rinadi)", () => {
    const field = fieldsInGroup(partnerFields, "connection").find((f) => f.key === "intake_cutoff_exempt");
    expect(field).toMatchObject({ type: "switch", labelKey: "fIntakeCutoffExemptLabel" });
  });

  it("⭐ yoqilsa — PATCH faqat `intake_cutoff_exempt: true` bilan", async () => {
    renderWithProviders(
      <ConnectionSettings connection={partner({ intake_cutoff_exempt: false })} fields={partnerFields} onSaved={vi.fn()} />,
    );
    const toggle = screen.getByRole("switch", { name: new RegExp(LABEL) });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Saqlash" }));

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1));
    expect(mocks.patch).toHaveBeenCalledWith("admin/partners/7", { intake_cutoff_exempt: true });
  });

  it("yoqilgan holat ko'rinadi; o'chirilsa — `false` yuboriladi", async () => {
    renderWithProviders(
      <ConnectionSettings connection={partner({ intake_cutoff_exempt: true })} fields={partnerFields} onSaved={vi.fn()} />,
    );
    const toggle = screen.getByRole("switch", { name: new RegExp(LABEL) });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Saqlash" }));

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("admin/partners/7", { intake_cutoff_exempt: false }));
  });
});
