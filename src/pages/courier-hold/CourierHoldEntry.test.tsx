import { screen } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/test-utils";
import CourierHoldEntry from "./CourierHoldEntry";

vi.mock("./index", () => ({ default: () => <p>courier-hold-page</p> }));

const LocationProbe = () => {
  const { pathname, search } = useLocation();
  return <span data-testid="location">{`${pathname}${search}`}</span>;
};

const open = (role: string, route: string) =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/courier-hold" element={<CourierHoldEntry />} />
        <Route path="*" element={null} />
      </Routes>
      <LocationProbe />
    </>,
    { route, preloadedState: { role: { id: "1", role, region: null, name: role } } as never },
  );

/** Ega 2026-12-23: `/courier-hold` — kuryerga o'z sahifasi, qolganlarga Buyurtmalardagi «Limitdan oshganlar». */
describe("CourierHoldEntry", () => {
  it("kuryer — o'z «Kuryerdagi buyurtmalar» sahifasi (o'zgarmagan)", () => {
    open("courier", "/courier-hold?tab=near_48");
    expect(screen.getByText("courier-hold-page")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/courier-hold?tab=near_48");
  });

  it.each([
    ["superadmin", "/courier-hold", "/orders?overdue=72&holder=COURIER"],
    ["admin", "/courier-hold?tab=couriers&courier=27", "/orders?overdue=48&holder=COURIER&orderCourierId=27"],
    ["manager", "/courier-hold?tab=near_48", "/orders?courier_hold=near_48"],
    ["market", "/courier-hold", "/orders?overdue=72&holder=COURIER"],
  ])("%s — /orders ga yo'naltiriladi", (role, route, target) => {
    open(role, route);
    expect(screen.queryByText("courier-hold-page")).not.toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent(target);
  });
});
