/**
 * payrollRoutes: PayrollSummary endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { eq, and, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireNonPOS } from "../../auth";
import { voucherEntries, vouchers } from "@shared/schema";
import { MoneyDecimal, sumMoney } from "../../lib/money";

export function registerPayrollSummaryRoutes(app: Express) {
  // Get employees with calculated balances from transactions
  app.get("/api/payroll/employees-with-balances", requireAuth, async (req, res) => {
    // Disable HTTP caching - employee balances are dynamically calculated
    res.set("Cache-Control", "no-store");
    try {
      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }

      const employeesWithBalances = await storage.getEmployeesWithBalances(req.session.currentCompanyId);
      res.json(employeesWithBalances);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Get worker payment summary (total paid to each worker)
  app.get("/api/payroll/worker-payments-summary", requireAuth, requireNonPOS, async (req, res) => {
    try {
      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }

      // Get all employees of type Worker for current company
      const allEmployees = await storage.getAllEmployees(req.session.currentCompanyId);
      const workers = allEmployees.filter((emp) => emp.employeeType === "Worker");

      // Get all ledger accounts for current company
      const allAccounts = await storage.getAllLedgerAccounts(req.session.currentCompanyId);

      // Each worker's employee liability account (code EMP-{worker.code}), and the
      // credits (payments to the worker) on each of those accounts, summed in one query.
      const accountFor = new Map(
        workers.map((worker) => [worker.id, allAccounts.find((a) => a.code === `EMP-${worker.code}`)])
      );
      const accountIds = [...new Set([...accountFor.values()].flatMap((account) => (account ? [account.id] : [])))];
      const paidByAccount = new Map<number, string>();
      if (accountIds.length) {
        const totals = await db
          .select({
            ledgerAccountId: voucherEntries.ledgerAccountId,
            paid: sql<string>`COALESCE(SUM(NULLIF(${voucherEntries.creditAmount}, 'NaN')), 0)::text`,
          })
          .from(voucherEntries)
          .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
          .where(
            and(
              eq(vouchers.companyId, req.session.currentCompanyId),
              inArray(voucherEntries.ledgerAccountId, accountIds),
              isNull(vouchers.deletedAt),
              eq(vouchers.optional, false)
            )
          )
          .groupBy(voucherEntries.ledgerAccountId);
        for (const row of totals) if (row.ledgerAccountId != null) paidByAccount.set(row.ledgerAccountId, row.paid);
      }

      const workerPayments = workers.map((worker) => {
        const employeeAccount = accountFor.get(worker.id);
        const totalPaid = employeeAccount
          ? sumMoney([paidByAccount.get(employeeAccount.id) ?? "0"])
          : new MoneyDecimal(0);
        return {
          workerId: worker.id,
          workerCode: worker.code,
          workerName: `${worker.firstName} ${worker.lastName}`,
          totalPaid: totalPaid.toFixed(2),
        };
      });

      // Calculate grand total
      const grandTotal = sumMoney(workerPayments.map((wp) => wp.totalPaid));

      res.json({
        workerPayments,
        grandTotal: grandTotal.toFixed(2),
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
