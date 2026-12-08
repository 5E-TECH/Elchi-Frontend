import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getSalaryList,
  normalizeSalaryAccount,
  normalizeSalaryChanges,
  normalizeSalaryList,
  normalizeSalaryPaymentResult,
  paySalary,
} from "./salaryApi";

const apiMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("../../../shared/api/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../shared/api/api")>()),
  api: apiMock,
}));

describe("2026-12-07 maosh API", () => {
  beforeEach(() => {
    apiMock.get.mockReset();
    apiMock.post.mockReset();
  });

  it("ro'yxat: konvertdan, son/sana normalizatsiyasi, avans manfiy", () => {
    const list = normalizeSalaryList({
      statusCode: 200,
      message: "ok",
      data: {
        scope: "main",
        branch_id: null,
        rows: [
          {
            user_id: "5",
            name: "Ali",
            role: "courier",
            salary: "3000000.00",
            payment_day: 10,
            hired_at: "2026-01-10",
            payer: "hq",
            payer_explicit: null,
            branch: { id: "7", name: "Samarqand", ownership: "owned" },
            balance: -250000,
            next_payment_date: "2026-12-10",
            last_payment: { amount: 500000, date: "2026-11-10T05:00:00Z", method: "cash" },
          },
        ],
        totals: { count: 1, balance: -250000, debt: 0 },
      },
    });
    expect(list.rows[0]).toMatchObject({
      userId: "5",
      salary: 3_000_000,
      paymentDay: 10,
      hiredAt: "2026-01-10",
      payer: "hq",
      branch: { id: "7", ownership: "owned" },
      balance: -250_000,
      lastPayment: { amount: 500_000, method: "cash" },
    });
    expect(list.totals).toEqual({ count: 1, balance: -250_000, debt: 0 });
  });

  it("hisob va tarix: qaytarilgan to'lov belgisi, kim yozgani", () => {
    const account = normalizeSalaryAccount({
      data: {
        user: { id: "5", name: "Ali", role: "courier", salary: 3000000, payment_day: 10, payer: "branch" },
        balance: 1000,
        entries: [
          {
            id: "9",
            kind: "payment",
            amount: -500000,
            balance_after: 1000,
            payment_method: "cash",
            reversed: true,
            created_by: { id: "2", name: "Admin", role: "admin" },
          },
        ],
      },
    });
    expect(account.user.payer).toBe("branch");
    expect(account.entries[0]).toMatchObject({ kind: "payment", amount: -500_000, reversed: true });
    expect(account.entries[0].createdBy).toEqual({ id: "2", name: "Admin", role: "admin" });

    const changes = normalizeSalaryChanges({
      data: [{ id: "1", kind: "change", old_salary: 1000000, new_salary: 1500000, effective_from: "2026-12-07" }],
    });
    expect(changes[0]).toMatchObject({ kind: "change", oldSalary: 1_000_000, newSalary: 1_500_000 });
  });

  it("to'lov natijasi: avans va takroriy so'rov", () => {
    expect(
      normalizeSalaryPaymentResult({
        statusCode: 200,
        data: { entry: { id: "3", user_id: "5", kind: "payment", amount: -10 }, balance_after: -10, idempotent: true },
      }),
    ).toMatchObject({ entryId: "3", balanceAfter: -10, advance: true, idempotent: true });
  });

  it("so'rovlar: branch_id faqat berilganda; to'lovda Idempotency-Key", async () => {
    apiMock.get.mockResolvedValue({ data: { data: { rows: [] } } });
    await getSalaryList({ scope: "main" });
    expect(apiMock.get).toHaveBeenCalledWith("finance/salaries", { params: { scope: "main" } });
    await getSalaryList({ scope: "branch", branchId: "7" });
    expect(apiMock.get).toHaveBeenLastCalledWith("finance/salaries", { params: { scope: "branch", branch_id: "7" } });

    apiMock.post.mockResolvedValue({ data: { statusCode: 201, data: { entry: { id: "1" }, balance_after: 0 } } });
    await paySalary({ body: { user_id: "5", amount: 100, method: "cash" }, idempotencyKey: "k1" });
    expect(apiMock.post).toHaveBeenCalledWith(
      "finance/salaries/pay",
      { user_id: "5", amount: 100, method: "cash" },
      { headers: { "Idempotency-Key": "k1" } },
    );
  });
});
