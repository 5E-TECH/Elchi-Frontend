import { fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { useIsStillHere } from "./useIsStillHere";

/** Javob kech kelganda «foydalanuvchi hali shu sahifadami?» (2026-12-20). */
describe("useIsStillHere", () => {
  const checks: (() => boolean)[] = [];
  const PATHS = ["/mails/7", "/mails/7?q=ali", "/mails/8", "/orders"];
  const links = PATHS.map((to) => (
    <Link key={to} to={to}>
      {to}
    </Link>
  ));
  const Page = () => {
    checks.push(useIsStillHere());
    return links;
  };
  const go = (to: string) => fireEvent.click(screen.getByRole("link", { name: to }));

  it("shu sahifada (qidiruv o'zgarsa ham) — ha; boshqa pochta yoki boshqa sahifa — yo'q, qaytib kelinsa ham", () => {
    render(
      <MemoryRouter initialEntries={["/mails/7"]}>
        <Routes>
          <Route path="/mails/:id" element={<Page />} />
          <Route path="/orders" element={links} />
        </Routes>
      </MemoryRouter>,
    );
    const started = checks.at(-1)!;
    expect(started()).toBe(true);
    go("/mails/7?q=ali");
    expect(started()).toBe(true);

    // O'sha komponent, boshqa pochta.
    go("/mails/8");
    expect(started()).toBe(false);
    go("/mails/7");
    expect(started()).toBe(true);

    // Sahifa yopilgan: keyin yana ochilsa ham bu — yangi sahifa.
    go("/orders");
    expect(started()).toBe(false);
    go("/mails/7");
    expect(started()).toBe(false);
    expect(checks.at(-1)!()).toBe(true);
  });
});
