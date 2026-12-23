/** What the server puts right, or only reports, in the data when it starts. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "../server/lib/logger";
import { runBootDataOperations } from "../server/runBootDataOperations";
import { runBootHistoricalReconciliation } from "../server/runBootHistoricalReconciliation";
import { runPhase3PayrollDaybookRepair } from "../server/services/accounting/payrollDaybookRepair";
import { bootstrapRecurringJournalFromEnvironment } from "../server/services/accounting/recurringJournalBootstrap";
import { inspectHistoricalProductionBonusExpenseAccounts } from "../server/services/factory/productionBonusExpenseReclassification";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld, type ReportWorld } from "./helpers/reportCaseWorld";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function wages(w: ReportWorld) {
  const insert = rowInserter(w.one);
  const cash = await w.ledger("Till", "Cash");
  const cost = await w.ledger("Wages", "Expense");
  const worker = await insert("factory_workers", { company_id: w.companyId, full_name: "Ana" });
  const payroll = (month: string, net: number) =>
    insert("factory_payrolls", {
      company_id: w.companyId,
      worker_id: worker,
      period_start: `2026-${month}-01`,
      period_end: `2026-${month}-28`,
      status: "PAID",
      net_salary: net,
      cash_account_id: cash,
    });
  const pay = async (id: number, day: string, amount: number) => {
    const voucher = await w.voucher("Payment", day, { total: amount });
    await w.q("UPDATE vouchers SET voucher_number=$2 WHERE id=$1", [voucher, `PAYMENT-PAY-${id}-1`]);
    await w.entry(voucher, cost, amount, 0);
    await w.entry(voucher, cash, 0, amount);
  };
  const daybook = (over: Record<string, unknown>) =>
    insert("factory_daybook_entries", {
      company_id: w.companyId,
      tx_date: "2026-02-28",
      tx_type: "PAYROLL_PAYMENT",
      description: "Payroll",
      ...over,
    });
  const book = () =>
    w.q(
      `SELECT reference_id,reference_table,tx_date::text AS day,amount_usd::numeric::float AS usd,description,created_by
         FROM factory_daybook_entries WHERE company_id=$1 ORDER BY reference_id`,
      [w.companyId]
    );
  return { payroll, pay, daybook, book };
}

describe("paid wages and the factory daybook", () => {
  it("links old payment rows, adds the missing one and drops empty markers, once", () =>
    withReportWorld(async (w) => {
      const { payroll, pay, daybook, book } = await wages(w);
      const linked = await payroll("02", 100);
      const missing = await payroll("03", 250);
      await pay(missing, "2026-03-31", 250);
      await daybook({ reference_id: linked, amount_usd: 100, amount_currency: 100 });
      await daybook({ description: "Payroll bulk paid: 2 workers" });

      expect(await runPhase3PayrollDaybookRepair()).toEqual({
        companiesChecked: 1,
        legacyRowsRelinked: 1,
        missingRowsInserted: 1,
        zeroAmountBulkMarkersRemoved: 1,
      });
      expect(await book()).toEqual([
        expect.objectContaining({ reference_id: linked, reference_table: "factory_payrolls", usd: 100 }),
        {
          reference_id: missing,
          reference_table: "factory_payrolls",
          day: "2026-03-31",
          usd: 250,
          description: "Payroll paid: Ana – 250.00 (2026-03-01 – 2026-03-28)",
          created_by: "phase3-historical-repair",
        },
      ]);
      expect(await runPhase3PayrollDaybookRepair()).toMatchObject({
        legacyRowsRelinked: 0,
        missingRowsInserted: 0,
        zeroAmountBulkMarkersRemoved: 0,
      });
    }));

  it("stops instead of inventing a payment it cannot prove", () =>
    withReportWorld(async (w) => {
      const { payroll, pay } = await wages(w);
      const unproved = await payroll("02", 100);
      await pay(unproved, "2026-02-28", 90);
      await expect(runPhase3PayrollDaybookRepair()).rejects.toThrow(
        `could not prove 1 payroll mirror(s) in company ${w.companyId}: ${unproved}`
      );
    }));

  it("stops when the daybook shows another amount than the wage", () =>
    withReportWorld(async (w) => {
      const { payroll, daybook } = await wages(w);
      const wrong = await payroll("02", 100);
      await daybook({ reference_id: wrong, reference_table: "factory_payrolls", amount_usd: 60 });
      await expect(runPhase3PayrollDaybookRepair()).rejects.toThrow(
        `found amount mismatch(es) in company ${w.companyId}: ${wrong}`
      );
    }));
});

describe("starting the server", () => {
  it("prepares the accounts of every company and turns a named journal into a repeating one", () =>
    withReportWorld(async (w) => {
      const errors = vi.spyOn(logger, "error");
      const rent = await w.ledger("Rent", "Expense");
      const cash = await w.ledger("Till", "Cash");
      const voucher = await w.voucher("Journal", "2026-02-28", { total: 40, description: "Rent" });
      await w.entry(voucher, rent, 40, 0);
      await w.entry(voucher, cash, 0, 40);
      const [{ number }] = await w.q<{ number: string }>("SELECT voucher_number AS number FROM vouchers WHERE id=$1", [
        voucher,
      ]);
      const repeating = () =>
        w.q("SELECT source_voucher_id,timezone FROM recurring_journals WHERE company_id=$1", [w.companyId]);

      await bootstrapRecurringJournalFromEnvironment();
      vi.stubEnv("RECURRING_JOURNAL_BOOTSTRAP_VOUCHER_NUMBER", number);
      await bootstrapRecurringJournalFromEnvironment();
      expect(errors).toHaveBeenLastCalledWith(
        expect.stringContaining("configuration is incomplete"),
        expect.anything()
      );
      vi.stubEnv("RECURRING_JOURNAL_BOOTSTRAP_COMPANY_ID", String(w.companyId));
      vi.stubEnv("RECURRING_JOURNAL_BOOTSTRAP_VOUCHER_NUMBER", "NONE");
      await bootstrapRecurringJournalFromEnvironment();
      expect(errors).toHaveBeenLastCalledWith(expect.stringContaining("voucher was not found"), expect.anything());
      expect(await repeating()).toEqual([]);

      vi.stubEnv("RECURRING_JOURNAL_BOOTSTRAP_VOUCHER_NUMBER", number);
      vi.stubEnv("RECURRING_JOURNAL_BOOTSTRAP_TIMEZONE", "Africa/Lusaka");
      const before = await w.q("SELECT id FROM ledger_accounts WHERE company_id=$1", [w.companyId]);
      await runBootDataOperations();
      expect(await repeating()).toEqual([{ source_voucher_id: voucher, timezone: "Africa/Lusaka" }]);
      const after = await w.q("SELECT id FROM ledger_accounts WHERE company_id=$1", [w.companyId]);
      expect(after.length).toBeGreaterThan(before.length);
      expect(errors).toHaveBeenCalledTimes(2);
    }));

  it("reports old bonus payments that no longer match their voucher and changes nothing", () =>
    withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      await w.q("INSERT INTO companies(id,code,name,company_type) VALUES(12,$1,'Bonus factory','factory')", [
        `${w.tag}12`,
      ]);
      const cash = await w.ledger("Till", "Cash", { companyId: 12 });
      const bonus = await w.ledger("Bonus", "Expense", { companyId: 12 });
      await w.q("UPDATE ledger_accounts SET code='FACTORY_PRODUCTION_BONUS_EXPENSE' WHERE id=$1", [bonus]);
      const worker = await insert("factory_workers", { company_id: 12, full_name: "Ana" });
      const paid = async (id: number, claimed: number, posted: number) => {
        const voucher = await insert("vouchers", {
          company_id: 12,
          voucher_number: `BON-${id}`,
          voucher_type: "Payment",
          voucher_date: "2026-10-31",
          total_amount: posted,
        });
        await w.entry(voucher, bonus, posted, 0);
        await w.entry(voucher, cash, 0, posted);
        await insert("factory_target_bonus_manual_payments", {
          id,
          company_id: 12,
          worker_id: worker,
          week_start: `2026-10-${10 + id}`,
          payment_date: "2026-10-31",
          amount_usd: claimed,
          cash_ledger_account_id: cash,
          expense_ledger_account_id: bonus,
          payment_voucher_id: voucher,
          posted_by: w.userId,
          request_key: `00000000-0000-4000-8000-00000000000${id}`,
        });
        return voucher;
      };
      await paid(1, 30, 30);
      const edited = await paid(2, 50, 45);
      const report = {
        inspected: 2,
        discrepancies: [
          {
            paymentId: 2,
            voucherId: edited,
            claimedUsd: "50.00",
            postedExpenseDebitUsd: "45.00",
            postedCashCreditUsd: "45.00",
            expenseAccountCode: "FACTORY_PRODUCTION_BONUS_EXPENSE",
            lineCount: 2,
            status: "POSTED",
          },
        ],
      };
      expect(await inspectHistoricalProductionBonusExpenseAccounts()).toEqual(report);
      expect(await inspectHistoricalProductionBonusExpenseAccounts()).toEqual(report);

      const warned = vi.spyOn(logger, "warn");
      await runBootHistoricalReconciliation();
      expect(warned).not.toHaveBeenCalled();
      vi.stubEnv("RENDER_SERVICE_ID", "srv-d6kibgtactks739u7vl0");
      await runBootHistoricalReconciliation();
      expect(warned).toHaveBeenCalledWith("[startup] Historical bonus inspection skipped on unexpected database");
    }));
});
