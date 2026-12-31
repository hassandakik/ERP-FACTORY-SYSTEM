/** The month-end payroll tick on real companies: who is due, what is calculated and what is posted. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { runMonthEndPayrollSchedulerTick } from "../server/services/scheduler/monthEndPayrollScheduler";
import { postCompanyMonthlyPayroll } from "../server/services/payroll/monthlyPayrollPostingService";
import { calculateCompanyMonthlyPayroll } from "../server/services/payroll/monthlySalaryCalculationService";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

// 23:10 in Beirut, the clock of a company with no timezone saved.
const MONTH_END = new Date("2025-03-31T20:10:00Z");
const NEXT_WEEK = new Date("2025-04-03T10:00:00Z");

function staff(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const employee = (first: string, salary: string, extra: Record<string, unknown> = {}) =>
    insert("employees", {
      company_id: w.companyId,
      code: `${w.tag}${first}`,
      first_name: first,
      last_name: "Test",
      join_date: "2025-01-01",
      monthly_salary: salary,
      ...extra,
    });
  const group = async (name: string, employeeId: number) => {
    const id = await insert("employee_groups", { company_id: w.companyId, name });
    await insert("employee_group_members", { employee_group_id: id, employee_id: employeeId });
  };
  const entries = () =>
    w.q(
      `SELECT la.code, ve.employee_id AS employee, ve.debit_amount::float8 AS debit, ve.credit_amount::float8 AS credit
         FROM voucher_entries ve JOIN vouchers v ON v.id=ve.voucher_id
         LEFT JOIN ledger_accounts la ON la.id=ve.ledger_account_id
        WHERE v.company_id=$1 ORDER BY ve.id`,
      [w.companyId]
    );
  /** The tick covers every ERP company of the database; look at this one only. */
  const tick = async (now: Date) => {
    const result = await runMonthEndPayrollSchedulerTick(now);
    return {
      due: result.candidates.filter((item) => item.companyId === w.companyId),
      posted: result.postingResults.filter((item) => item.companyId === w.companyId),
      enabled: result.postingEnabled,
    };
  };
  return { insert, employee, group, entries, tick };
}

const inErp = (work: (w: FactoryWorld) => Promise<void>) => withFactoryWorld(work, { companyType: "erp" });
afterEach(() => vi.unstubAllEnvs());

describe("month-end payroll tick", () => {
  it("only calculates until posting is switched on, then posts each month once", async () => {
    await inErp(async (w) => {
      const s = staff(w);
      const ada = await s.employee("Ada", "500");
      const ben = await s.employee("Ben", "300.50");
      await s.employee("Unpaid", "0");
      await s.group("Drivers", ada);
      vi.stubEnv("AUTO_MONTHLY_PAYROLL_POSTING_ENABLED", "false");
      expect(await s.tick(new Date("2025-03-15T12:00:00Z"))).toMatchObject({ due: [], posted: [] });
      expect(await s.tick(MONTH_END)).toMatchObject({
        enabled: false,
        due: [{ payrollMonth: "2025-03", businessDate: "2025-03-31", timezone: "Asia/Beirut", trigger: "month-end" }],
        posted: [],
      });
      expect(await s.entries()).toEqual([]);

      vi.stubEnv("AUTO_MONTHLY_PAYROLL_POSTING_ENABLED", "true");
      const caughtUp = await s.tick(NEXT_WEEK);
      expect(caughtUp.due).toMatchObject([{ payrollMonth: "2025-03", trigger: "missed-month-end-catch-up" }]);
      expect(caughtUp.posted).toMatchObject([
        { status: "posted", employeeCount: 2, skippedEmployeeCount: 1, totalSalary: "800.50" },
      ]);
      const posted = await s.entries();
      expect(posted.filter((line) => line.debit)).toHaveLength(2);
      expect(posted.filter((line) => line.credit)).toEqual([
        { code: null, employee: ada, debit: 0, credit: 500 },
        { code: null, employee: ben, debit: 0, credit: 300.5 },
      ]);
      const balances = await w.q(
        "SELECT current_balance::float8 AS balance FROM employees WHERE id = ANY($1::int[]) ORDER BY id",
        [[ada, ben]]
      );
      expect(balances).toEqual([{ balance: 500 }, { balance: 300.5 }]);
      expect(await s.tick(NEXT_WEEK)).toMatchObject({ due: [], posted: [] });
      expect(await s.entries()).toHaveLength(posted.length);
    });
  });

  it("uses the company clock and holds the month when that clock is not a real time zone", async () => {
    await inErp(async (w) => {
      const s = staff(w);
      await s.employee("Ada", "500");
      vi.stubEnv("AUTO_MONTHLY_PAYROLL_POSTING_ENABLED", "true");
      await s.insert("company_settings", { company_id: w.companyId, timezone: "Asia/Tokyo" });
      expect((await s.tick(new Date("2025-03-31T14:30:00Z"))).due).toMatchObject([
        { timezone: "Asia/Tokyo", trigger: "month-end", timezoneFallback: false },
      ]);
    });
    await inErp(async (w) => {
      const s = staff(w);
      await s.employee("Ada", "500");
      vi.stubEnv("AUTO_MONTHLY_PAYROLL_POSTING_ENABLED", "true");
      await s.insert("company_settings", { company_id: w.companyId, timezone: "Mars/Base" });
      const held = await s.tick(MONTH_END);
      expect(held.due).toMatchObject([{ timezone: "Asia/Beirut", timezoneFallback: true }]);
      expect(held.posted).toMatchObject([{ status: "held", payrollMonth: "2025-03" }]);
      expect(await s.entries()).toEqual([]);
    });
  });

  it("holds employees in two groups and refuses a calculation the staff has moved on from", async () => {
    await inErp(async (w) => {
      const s = staff(w);
      const ada = await s.employee("Ada", "500");
      const month = () => calculateCompanyMonthlyPayroll(w.companyId, "2025-03");
      const stale = await month();
      await w.q("UPDATE employees SET monthly_salary=600 WHERE id=$1", [ada]);
      expect(await postCompanyMonthlyPayroll(stale)).toMatchObject({
        status: "failed",
        error: "Monthly salary changed for Ada Test; no payroll was posted.",
      });
      const ungrouped = await month();
      await s.group("Drivers", ada);
      expect((await postCompanyMonthlyPayroll(ungrouped)).error).toBe(
        "Employee group changed for Ada Test; no payroll was posted."
      );
      const beforeHire = await month();
      await s.employee("Ben", "100");
      expect((await postCompanyMonthlyPayroll(beforeHire)).error).toBe(
        "Eligible employee roster changed after payroll calculation; retry the next scheduler tick."
      );
      await s.group("Cleaners", ada);
      const held = await postCompanyMonthlyPayroll(await month());
      expect(held.status).toBe("held");
      expect(Object.values(held.heldReasons ?? {})).toEqual([1]);
      expect(await s.entries()).toEqual([]);
    });
  });
});
