/**
 * The start-up payroll Daybook repair finds the companies that need work with
 * one read and opens a transaction only for those. Every repair still happens
 * and every broken invariant still refuses the start.
 */
import { describe, expect, it, vi } from "vitest";
import { runPhase3PayrollDaybookRepair } from "../server/services/accounting/payrollDaybookRepair";
import { companiesNeedingPayrollDaybookRepair } from "../server/services/accounting/payrollDaybookRepairCandidates";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function payrollBooks(w: FactoryWorld) {
  const worker = await w.one("INSERT INTO factory_workers (company_id, full_name) VALUES ($1,'Amina') RETURNING id", [
    w.companyId,
  ]);
  const cash = await w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1,$2,'Cash','Cash') RETURNING id`,
    [w.companyId, `${w.tag}C`]
  );
  const wages = await w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1,$2,'Wages','Expense') RETURNING id`,
    [w.companyId, `${w.tag}W`]
  );
  const payroll = (net: string, status = "PAID") =>
    w.one(
      `INSERT INTO factory_payrolls (company_id, worker_id, period_start, period_end, net_salary, status, cash_account_id)
       VALUES ($1,$2,'2026-06-01','2026-06-30',$3,$4,$5) RETURNING id`,
      [w.companyId, worker, net, status, cash]
    );
  const entry = (reference: number | null, table: string | null, amount: string, description = "Payroll paid") =>
    w.one(
      `INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, reference_id, reference_table, description, amount_currency, amount_usd)
       VALUES ($1,'2026-06-30','PAYROLL_PAYMENT',$2,$3,$4,$5::numeric,$5::numeric) RETURNING id`,
      [w.companyId, reference, table, description, amount]
    );
  const paidVoucher = async (payrollId: number, amount: string) => {
    const voucher = await w.one(
      `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
       VALUES ($1,$2,'Payment','2026-07-02',$3) RETURNING id`,
      [w.companyId, `PAYMENT-PAY-${payrollId}-1`, amount]
    );
    await w.q(
      `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount)
       VALUES ($1,$4,$3::numeric,0), ($1,$2,0,$3::numeric)`,
      [voucher, cash, amount, wages]
    );
  };
  return { payroll, entry, paidVoucher };
}

/** Whether the per-company repair ran for this company during `work`. */
async function repaired(w: FactoryWorld, work: () => Promise<unknown>) {
  const query = vi.spyOn(w.client, "query");
  try {
    await work();
    return query.mock.calls.some((call) => {
      const [, values]: readonly unknown[] = call;
      return Array.isArray(values) && values.includes(`phase3-payroll-daybook:${w.companyId}`);
    });
  } finally {
    query.mockRestore();
  }
}

describe("payroll Daybook start-up repair", () => {
  it("skips a company with nothing to repair but still counts it as checked", () =>
    withFactoryWorld(async (w) => {
      const { payroll, entry } = await payrollBooks(w);
      await entry(await payroll("150.00"), "factory_payrolls", "150.00");
      await payroll("0");
      await payroll("90.00", "DRAFT");
      await entry(null, null, "0", "Another zero entry");
      await entry(await payroll("70.00", "DRAFT"), null, "70.00");
      const linked = await payroll("60.00");
      await entry(linked, "factory_payrolls", "60.00");
      await entry(linked, null, "60.00");
      const summary = { value: null as Awaited<ReturnType<typeof runPhase3PayrollDaybookRepair>> | null };
      expect(await repaired(w, async () => (summary.value = await runPhase3PayrollDaybookRepair()))).toBe(false);
      const [{ companies }] = await w.q("SELECT COUNT(*)::int AS companies FROM companies");
      expect(summary.value).toEqual({
        companiesChecked: companies,
        legacyRowsRelinked: 0,
        missingRowsInserted: 0,
        zeroAmountBulkMarkersRemoved: 0,
      });
    }));

  it("relinks a legacy row, removes a bulk marker and rebuilds a missing mirror", () =>
    withFactoryWorld(async (w) => {
      const { payroll, entry, paidVoucher } = await payrollBooks(w);
      const legacyPayroll = await payroll("150.00");
      const legacyRow = await entry(legacyPayroll, null, "150.00");
      await entry(null, null, "0", "Payroll bulk paid: 4 workers");
      const missing = await payroll("80.00");
      await paidVoucher(missing, "80.00");

      const summary = await runPhase3PayrollDaybookRepair();
      expect(summary).toMatchObject({ legacyRowsRelinked: 1, missingRowsInserted: 1, zeroAmountBulkMarkersRemoved: 1 });
      const rows = await w.q(
        `SELECT id, tx_date::text AS date, reference_id, reference_table, amount_usd::numeric(12,2)::text AS usd
           FROM factory_daybook_entries WHERE company_id = $1 ORDER BY id`,
        [w.companyId]
      );
      expect(rows).toEqual([
        {
          id: legacyRow,
          date: "2026-06-30",
          reference_id: legacyPayroll,
          reference_table: "factory_payrolls",
          usd: "150.00",
        },
        {
          id: expect.any(Number),
          date: "2026-07-02",
          reference_id: missing,
          reference_table: "factory_payrolls",
          usd: "80.00",
        },
      ]);
      expect((await companiesNeedingPayrollDaybookRepair()).has(w.companyId)).toBe(false);
    }));

  it.each(["marker", "relink"])("runs for a company whose only problem is a %s", (problem) =>
    withFactoryWorld(async (w) => {
      const { payroll, entry } = await payrollBooks(w);
      if (problem === "marker") await entry(null, null, "0", "Payroll bulk paid: 4 workers");
      else await entry(await payroll("150.00"), null, "150.00");
      expect(await repaired(w, runPhase3PayrollDaybookRepair)).toBe(true);
    })
  );

  it("refuses a paid payroll without provable payment evidence", () =>
    withFactoryWorld(async (w) => {
      const { payroll, paidVoucher } = await payrollBooks(w);
      const unproven = await payroll("80.00");
      await paidVoucher(unproven, "79.00");
      await expect(runPhase3PayrollDaybookRepair()).rejects.toThrow(
        `could not prove 1 payroll mirror(s) in company ${w.companyId}: ${unproven}`
      );
    }));

  it("refuses a payroll with two mirrors", () =>
    withFactoryWorld(async (w) => {
      const { payroll, entry } = await payrollBooks(w);
      const doubled = await payroll("80.00");
      await entry(doubled, "factory_payrolls", "80.00");
      await entry(doubled, "factory_payrolls", "80.00");
      await expect(runPhase3PayrollDaybookRepair()).rejects.toThrow(`company ${w.companyId}: ${doubled}`);
    }));

  it("refuses a mirror with another amount", () =>
    withFactoryWorld(async (w) => {
      const { payroll, entry } = await payrollBooks(w);
      const wrong = await payroll("80.00");
      await entry(wrong, "factory_payrolls", "80.01");
      await expect(runPhase3PayrollDaybookRepair()).rejects.toThrow(
        `amount mismatch(es) in company ${w.companyId}: ${wrong}`
      );
    }));

  it("finds another company's problems when the runtime role is under row security", () =>
    withFactoryWorld(async (w) => {
      const { payroll } = await payrollBooks(w);
      await payroll("80.00");
      const other = await w.one("INSERT INTO companies(code,name) VALUES ($1,'Other') RETURNING id", [`${w.tag}O`]);
      await w.q("SELECT set_config('app.current_company_id', $1, true)", [String(other)]);
      await w.q("SET LOCAL ROLE erp_app");
      const needed = await companiesNeedingPayrollDaybookRepair();
      await w.q("RESET ROLE");
      expect([needed.has(w.companyId), needed.has(other)]).toEqual([true, false]);
    }));
});
