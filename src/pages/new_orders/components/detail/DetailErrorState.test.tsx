import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/test-utils";
import { DetailErrorState } from "./DetailErrorState";
import { DetailHeader } from "./DetailHeader";
import { normalizeOrderDetail } from "./orderDetailModel";

const httpError = (status: number, message: string) => ({ response: { status, data: { message } } });

describe("DetailErrorState — D-13", () => {
  it("⭐ 404: «Buyurtma topilmadi», backendning inglizcha matni yo'q, «Qayta urinish» o'rniga «Buyurtmalarga qaytish»", () => {
    const retry = vi.fn();
    renderWithProviders(
      <DetailErrorState orderId="99999999" error={httpError(404, "Order #99999999 topilmadi")} onRetry={retry} />,
    );

    expect(screen.getByText("Buyurtma topilmadi")).toBeInTheDocument();
    expect(screen.getByText(/№EL-100099999 raqamli buyurtma yo'q/)).toBeInTheDocument();
    expect(screen.queryByText(/Order #/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Qayta urinish" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Buyurtmalarga qaytish" })).toHaveAttribute("href", "/orders");
  });

  it("boshqa xato (500) — umumiy xato holati va «Qayta urinish»", () => {
    renderWithProviders(<DetailErrorState orderId="5" error={httpError(500, "boom")} onRetry={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Qayta urinish" })).toBeInTheDocument();
    expect(screen.queryByText("Buyurtma topilmadi")).not.toBeInTheDocument();
  });
});

describe("DetailErrorState — «Bu buyurtma endi sizda emas» (ega 2026-12-22)", () => {
  const leftViewer = (details: Record<string, unknown>) => ({
    response: {
      status: 403,
      data: {
        statusCode: 403,
        message: "Bu buyurtma endi sizda emas: 20.07.2026 13:38 da Bosh ofisga topshirilgan.",
        data: { reason: "order_left_viewer", details },
      },
    },
  });

  it("⭐ kuryer: Bosh ofisga topshirilgan — qachon, kim; «ruxsat yo'q» va «Qayta urinish» yo'q", () => {
    renderWithProviders(
      <DetailErrorState
        orderId="1452"
        error={leftViewer({
          to_type: "HQ",
          to_branch_name: null,
          to_courier_name: null,
          at: "2026-07-20T08:38:00.000Z",
          by_name: "HQ Registrator",
          current_holder_type: "HQ",
        })}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByText("Bu buyurtma Bosh ofisga topshirilgan")).toBeInTheDocument();
    expect(screen.getByText("№EL-101452")).toBeInTheDocument();
    expect(screen.getByText("Topshirilgan: 20.07.2026, 13:38 · Bajardi: HQ Registrator")).toBeInTheDocument();
    expect(screen.queryByText(/ruxsatingiz yo'q/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Qayta urinish" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Buyurtmalarga qaytish" })).toHaveAttribute("href", "/orders");
  });

  it("filialga (nomi bilan), keyin marketga qaytgan; nomsiz kuryer", () => {
    const { unmount } = renderWithProviders(
      <DetailErrorState
        orderId="5"
        error={leftViewer({ to_type: "BRANCH", to_branch_name: "Navoiy", current_holder_type: "MARKET" })}
      />,
    );
    expect(screen.getByText("Bu buyurtma «Navoiy» filialiga topshirilgan")).toBeInTheDocument();
    expect(screen.getByText("Hozir marketga qaytarilgan")).toBeInTheDocument();
    unmount();

    renderWithProviders(<DetailErrorState orderId="5" error={leftViewer({ to_type: "COURIER" })} />);
    expect(screen.getByText("Bu buyurtma boshqa kuryerga topshirilgan")).toBeInTheDocument();
  });

  it("sababsiz 403 yoki noma'lum yo'nalish — avvalgi «ruxsat yo'q» holati", () => {
    const { unmount } = renderWithProviders(
      <DetailErrorState orderId="5" error={httpError(403, "Bu buyurtmani ko'rishga ruxsat yo'q")} />,
    );
    expect(screen.getByText("Bu ma'lumotni ko'rishga ruxsatingiz yo'q")).toBeInTheDocument();
    unmount();

    renderWithProviders(<DetailErrorState orderId="5" error={leftViewer({ to_type: "MOON" })} />);
    expect(screen.getByText("Bu ma'lumotni ko'rishga ruxsatingiz yo'q")).toBeInTheDocument();
  });
});

describe("DetailHeader — nusxalash tugmasi", () => {
  it("⭐ D-13: buyurtma yo'q (topilmadi / yuklanmoqda) — nusxalash tugmasi yo'q", () => {
    renderWithProviders(<DetailHeader orderId="99999999" order={null} layout="default" onBack={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "№EL-100099999" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Raqamni nusxalash" })).not.toBeInTheDocument();
  });

  it("mavjud buyurtmada nusxalash bor", () => {
    const order = normalizeOrderDetail({ id: "95", status: "new" });
    renderWithProviders(<DetailHeader orderId="95" order={order} layout="default" onBack={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Raqamni nusxalash" })).toBeInTheDocument();
  });
});
