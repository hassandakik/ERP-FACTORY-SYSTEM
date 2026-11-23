/**
 * importCycleRoutes: ImportCycleDiagnostic endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { ledgerAccounts, vouchers, voucherEntries, employees } from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { sumMoney, toMoney } from "../../lib/money";
import { handleGetStatsImportCycleDiagnosticsStep1 } from "./handleGetStatsImportCycleDiagnosticsStep1";

export function registerImportCycleDiagnosticRoutes(app: Express) {
  // Import Cycle Diagnostics - analyze and explain what's causing imbalance
  app.get("/api/stats/import-cycle-diagnostics", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return res.status(400).json({ message: "No company selected" });
      }

      const step1Result = await handleGetStatsImportCycleDiagnosticsStep1(companyId);
      const { issues } = step1Result;

      // 5. Check if opening balance equity is significantly off
      const allLedgerAccounts = await db
        .select({
          openingBalance: ledgerAccounts.openingBalance,
          openingBalanceSide: ledgerAccounts.openingBalanceSide,
          accountType: ledgerAccounts.accountType,
        })
        .from(ledgerAccounts)
        .where(and(eq(ledgerAccounts.companyId, companyId), isNull(ledgerAccounts.deletedAt)));

      const drOpenings: string[] = [];
      const crOpenings: string[] = [];
      for (const account of allLedgerAccounts) {
        const openingBalanceRaw = account.openingBalance || "0";
        if (toMoney(openingBalanceRaw).isZero()) continue;
        const openingSide = account.openingBalanceSide || "Dr";
        if (openingSide === "Dr") {
          drOpenings.push(openingBalanceRaw);
        } else {
          crOpenings.push(openingBalanceRaw);
        }
      }
      const totalDrOpenings = sumMoney(drOpenings);
      const totalCrOpenings = sumMoney(crOpenings);

      const openingImbalance = totalDrOpenings.minus(totalCrOpenings).abs();
      if (openingImbalance.gt(100)) {
        issues.push({
          id: "opening-balance-imbalance",
          severity: "info",
          title: "Opening Balance Equity Adjustment",
          description: `Your opening debit balances ($${totalDrOpenings.toFixed(2)}) differ from opening credit balances ($${totalCrOpenings.toFixed(2)}) by $${openingImbalance.toFixed(2)}. This is treated as implicit opening equity.`,
          impact: openingImbalance.toNumber(),
          howToFix:
            "This is often normal when importing data from another system. If you need to balance it, add an opening balance to an Equity or Capital account to offset the difference.",
          category: "Opening Balances",
        });
      }

      // 6. Check for payroll liabilities without matching expenses
      const employeesData = await db
        .select({
          id: employees.id,
          currentBalance: employees.currentBalance,
        })
        .from(employees)
        .where(
          and(
            eq(employees.companyId, companyId),
            isNull(employees.deletedAt),
            sql`CAST(${employees.currentBalance} AS DECIMAL) > 100`
          )
        );

      if (employeesData.length > 0) {
        const totalOwed = sumMoney(employeesData.map((e) => e.currentBalance));

        issues.push({
          id: "employee-balances",
          severity: "info",
          title: "Outstanding Employee Balances",
          description: `You owe ${employeesData.length} employee(s) a total of $${totalOwed.toFixed(2)}. This is recorded as a liability.`,
          impact: totalOwed.toNumber(),
          howToFix:
            "These balances are normal and represent wages owed. Pay employees through Payroll to reduce these liabilities.",
          category: "Liabilities",
        });
      }

      // Check for Loans accounts with a net DEBIT balance (more debits than credits)
      // This is a sign that office charges were posted with the Loans account on the wrong side
      const loansAccounts = await db
        .select({
          id: ledgerAccounts.id,
          name: ledgerAccounts.name,
        })
        .from(ledgerAccounts)
        .where(
          and(
            eq(ledgerAccounts.companyId, companyId),
            eq(ledgerAccounts.accountType, "Loans"),
            isNull(ledgerAccounts.deletedAt)
          )
        );

      for (const loanAcct of loansAccounts) {
        const loanEntries = await db
          .select({
            creditAmount: voucherEntries.creditAmount,
            debitAmount: voucherEntries.debitAmount,
          })
          .from(voucherEntries)
          .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
          .where(
            and(
              eq(voucherEntries.ledgerAccountId, loanAcct.id),
              eq(vouchers.companyId, companyId),
              isNull(vouchers.deletedAt),
              eq(vouchers.optional, false)
            )
          );

        const netVoucherBalance = sumMoney(loanEntries.map((e) => e.creditAmount)).minus(
          sumMoney(loanEntries.map((e) => e.debitAmount))
        );

        if (netVoucherBalance.lt(-0.01)) {
          issues.push({
            id: `loans-net-debit-${loanAcct.id}`,
            severity: "warning",
            title: `Loans Account "${loanAcct.name}" Has Net Debit Balance — Office Charges May Be Posted Backwards`,
            description: `The Loans account "${loanAcct.name}" has been debited more than credited (net: $${netVoucherBalance.toFixed(2)}). This usually means office charges were recorded with the Loans account on the DEBIT side instead of the CREDIT side in the Offload dialog.`,
            impact: netVoucherBalance.abs().toNumber(),
            howToFix: `In the Offload dialog, the Loans/credit account should go in the "Cash Account" field (credit side). An expense or import account should go in the "Office Account" field (debit side). Reversing the direction will fix the import cycle balance.`,
            category: "Office Charges",
          });
        }
      }

      // Sort issues by impact (highest first), then by severity
      const severityOrder = { critical: 0, warning: 1, info: 2 };
      issues.sort((a, b) => {
        if (severityOrder[a.severity] !== severityOrder[b.severity]) {
          return severityOrder[a.severity] - severityOrder[b.severity];
        }
        return b.impact - a.impact;
      });

      // Calculate summary
      const criticalCount = issues.filter((i) => i.severity === "critical").length;
      const warningCount = issues.filter((i) => i.severity === "warning").length;
      const totalImpact = sumMoney(issues.map((i) => i.impact)).toNumber();

      res.json({
        issues,
        summary: {
          totalIssues: issues.length,
          criticalCount,
          warningCount,
          totalImpact,
        },
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Sales Report - gain/loss from POS transactions
}
