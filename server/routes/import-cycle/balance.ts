/**
 * importCycleRoutes: ImportCycleBalance endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { db } from "../../db";
import { companyStockValue } from "../../services/inventory/stock-valuation/stockValuation";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import {
  stockItems,
  stockAdjustmentVouchers,
  stockAdjustmentItems,
  containers,
  vouchers,
  salesItems,
  salaryAdvances,
} from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { classifyAccountType, expenseCategory } from "../../services/accounting/account/accountClassification";
import { loadBalanceRows } from "../../services/accounting/balances/ledgerBalanceEngine";
import { sumMoney, toMoney } from "../../lib/money";

import { _getCached, _setCached } from "./_helpers";
import { createImportCycleLedgerSums } from "./balanceLedgerSums";
import { sumImportCycleConsumption, sumImportCycleProduction } from "./balanceOperationalSums";
import { buildImportCycleBalanceResult } from "./balanceResult";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export { IMPORT_CYCLE_COMPONENT_BASIS } from "./balanceComponentBasis";

export function registerImportCycleBalanceRoutes(app: Express) {
  app.get("/api/stats/import-cycle-balance", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return sendNoCompanySelected(res);
      }

      const _cacheKey = `import-cycle-balance:${companyId}`;
      const _cached = _getCached(_cacheKey);
      if (_cached) return res.json(_cached);

      // Every ledger figure comes from the balance engine (wave 17 A): this
      // company's live vouchers by COALESCE(effective_date, voucher_date), each
      // master's opening with its side (a sideless opening takes its type's
      // usual side), each line counted once by the engine's ownership rule.
      // Types are matched case-insensitively and in every stored spelling
      // ("Loan" and "Loans"; "Expense" + subType "Indirect Expense"), and no
      // figure is clamped at zero any more: a debit liability or a credit
      // asset lowers its component instead of disappearing. Before, the route
      // summed its own lines by voucher date, matched exact type names, clamped
      // most components at zero and read employees.current_balance.
      const [companyAccounts, engineRows] = await Promise.all([
        storage.getAllLedgerAccounts(companyId, true),
        loadBalanceRows(db, { companyId }),
      ]);
      const { countedRows, ZERO, sumLedger, ofTypes, sumRows } = createImportCycleLedgerSums(
        companyAccounts,
        engineRows
      );

      const otwContainers = await db
        .select()
        .from(containers)
        .where(and(eq(containers.companyId, companyId), eq(containers.status, "OTW")));

      // 1. Supplier Balance (Cr positive: what we owe): the engine's suppliers
      // of this company (wave 13 owner decision 2), netted, debit balances
      // lowering it.
      const supplierBalance = sumRows("supplier").negated();

      // Operational (memo basis): containers on the way, at their invoice totals.
      const stockOtwValue = sumMoney(
        otwContainers.map((container) => {
          const gTotal = toMoney(container.grandTotal);
          return gTotal.isZero() ? toMoney(container.itemsTotal) : gTotal;
        })
      );

      // 3-5. Duty Agent / Transporter Agent / Loans (Cr positive), every stored spelling.
      const dutyAgentBalance = sumLedger(ofTypes("duty agent")).negated();
      const transporterAgentBalance = sumLedger(ofTypes("transporter agent")).negated();
      const loansBalance = sumLedger(ofTypes("loan", "loans")).negated();

      // 6. Cash (Dr positive)
      const cashBalance = sumLedger(ofTypes("cash"));

      // 7. Bank: ledger Bank accounts plus every bank account master (its own
      // opening and the lines that name it and no ledger account, engine rule).
      const bankBalance = sumLedger(ofTypes("bank")).plus(sumRows("bank"));

      // 8. Import Charges (directExpenseBalance) — accounts under IMPORT_CHARGES parent
      // Engine balances of the already-loaded accounts (no extra DB query).
      const importChargesParentAcc = companyAccounts.find((a) => a.code === "IMPORT_CHARGES");
      let directExpenseBalance = ZERO;
      if (importChargesParentAcc) {
        const importChargeIds = new Set([
          importChargesParentAcc.id,
          ...companyAccounts.filter((a) => a.parentId === importChargesParentAcc.id).map((a) => a.id),
        ]);
        // Display only (excluded from the formula): not counted.
        directExpenseBalance = sumLedger((acc) => importChargeIds.has(acc.id), false);
      }

      // 9. Indirect Expense, both storage forms (type, or Expense + subType).
      const indirectExpenseBalance = sumLedger(
        (acc) => expenseCategory(acc.accountType, acc.subType) === "Indirect Expense"
      );

      // 10. Income (credit balance = liability / revenue received). Every income
      // account by the shared classifier: Income, Revenue and Indirect Income in
      // either storage form (an "Indirect Income"-typed account used to be left out).
      const incomeBalance = sumLedger(
        (acc) => classifyAccountType(acc.accountType, acc.subType) === "income"
      ).negated();

      // 11. Stock Value on Floor (inventory in locations)
      // Wave 11: the one stock valuation (stockValuation.ts): SUM(total_value) over
      // the company's non-deleted locations, bale mirror left out, negative stock
      // not subtracting. quantity × average_rate drifted from the stored value.
      // NOTE: Exclude the value impact of Mixed vouchers since their production/consumption net to 0
      // The remaining component reads are independent and individually short.
      // Run them as one bounded batch (six leases against a 15-connection app
      // pool) to remove the long sequential tail without recreating pool pressure.
      const [stockValue, cogsData, adjustmentData, advancesData, stockItemsWithOpening] = await Promise.all([
        companyStockValue(db, companyId),
        db
          .select({
            totalCost: salesItems.totalCost,
          })
          .from(salesItems)
          .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
          .where(and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false))),
        db
          .select({
            totalAmount: stockAdjustmentItems.totalAmount,
            quantity: stockAdjustmentItems.quantity,
            adjustmentType: stockAdjustmentVouchers.adjustmentType,
          })
          .from(stockAdjustmentItems)
          .innerJoin(stockAdjustmentVouchers, eq(stockAdjustmentItems.adjustmentId, stockAdjustmentVouchers.id))
          .innerJoin(vouchers, eq(stockAdjustmentVouchers.voucherId, vouchers.id))
          .where(
            and(
              eq(vouchers.companyId, companyId),
              isNull(vouchers.deletedAt),
              eq(vouchers.optional, false),
              sql`LOWER(${stockAdjustmentVouchers.adjustmentType}) IN ('consumption', 'production', 'mixed')`
            )
          ),
        db
          .select({
            remainingBalance: salaryAdvances.remainingBalance,
          })
          .from(salaryAdvances)
          .where(and(eq(salaryAdvances.companyId, companyId), eq(salaryAdvances.fullyPaid, false))),
        db
          .select({
            openingValue: stockItems.openingValue,
          })
          .from(stockItems)
          .where(and(eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt))),
      ]);

      const stockOnFloorValue = toMoney(stockValue);

      // 12. Cost of Goods Sold (calculated from salesItems for non-optional, non-deleted sales vouchers)
      // This represents inventory that was sold and is now an expense
      const cogsBalance = sumMoney(cogsData.map((item) => item.totalCost));

      // 12b. Consumption expense (from stock adjustment items)
      // Includes: pure Consumption vouchers AND Mixed voucher items with negative quantity
      // This represents inventory that was consumed (not sold) and is now an expense
      const consumptionBalance = sumImportCycleConsumption(adjustmentData, ZERO);

      // 12c. Production balance (from stock adjustment items)
      // Includes: pure Production vouchers AND Mixed voucher items with positive quantity
      // Production INCREASES inventory (stockOnFloorValue goes up)
      const productionBalance = sumImportCycleProduction(adjustmentData, ZERO);

      // 13. Payroll Expenses: plain expense accounts named salary / payroll / wage.
      const isPayrollExpense = (acc: (typeof companyAccounts)[number]) =>
        expenseCategory(acc.accountType, acc.subType) === "Expense" && /salary|payroll|wage/i.test(acc.name || "");
      const payrollExpenseBalance = sumLedger(isPayrollExpense);

      // 14. Salary Advances (memo, not in the formula): the advances table's
      // remaining balance. Posted advances are already in the employees'
      // ledger balances (15), so adding the table again counted them twice.
      const salaryAdvancesBalance = sumMoney(advancesData.map((advance) => advance.remainingBalance));

      // 15. Payroll Liabilities (Cr positive): the engine's employees of this
      // company, netted (advances lower it). It was employees.current_balance,
      // a cache outside the ledger, positive balances only.
      const payrollLiabilitiesBalance = sumRows("employee").negated();

      // 16. Asset accounts (properties, guarantees, receivables — debit side)
      // and fixed-asset masters.
      const assetBalance = sumLedger(ofTypes("asset", "current asset", "fixed asset")).plus(sumRows("fixedAsset"));

      // 17. General Expense (plain Expense: Purchases etc.), display only —
      // excluded from the formula to avoid double-counting stockOnFloor.
      const generalExpenseBalance = sumLedger(
        (acc) => expenseCategory(acc.accountType, acc.subType) === "Expense",
        false
      );

      // 18. Government Taxes
      const governmentTaxesBalance = sumLedger(
        (acc) => expenseCategory(acc.accountType, acc.subType) === "Government Taxes"
      );

      // 19. Liability accounts (Cr positive)
      const liabilityBalance = sumLedger(ofTypes("liability", "current liability")).negated();

      // 20. Profit / Retained Earnings (Cr positive)
      const profitBalance = sumLedger(ofTypes("profit")).negated();

      // 20a. Equity and 20b. Accounts Payable (Cr positive). Their openings,
      // like every counted opening, are offset by the opening-balance equity
      // below, so each contributes its transactions as before.
      const equityTransactionBalance = sumLedger(ofTypes("equity")).negated();
      const apTransactionBalance = sumLedger(ofTypes("accounts payable")).negated();

      // 21. Opening Balance Equity (Cr positive): the implicit capital that
      // offsets the openings of every master counted above (ledger accounts,
      // banks, fixed assets, suppliers, employees), each with the engine's
      // side, so the formula compares movements, not openings. Before, it
      // summed every ledger opening with a sideless one taken as Dr, added
      // employee openings as Cr whatever their side, and left out the bank
      // and supplier openings the components counted.
      let openingBalanceEquity = ZERO;
      for (const row of countedRows) openingBalanceEquity = openingBalanceEquity.minus(row.masterOpening);

      // 22. Opening Stock Equity - stock items with opening values that weren't imported via PO
      // These are set via "Import Opening Balances" in Stock Items and need implicit equity offset
      const openingStockValue = sumMoney(stockItemsWithOpening.map((item) => item.openingValue));

      // Add opening stock value to the equity offset (it's an asset that needs balancing)
      // This is subtracted from the liability side calculation (negative equity offset)
      openingBalanceEquity = openingBalanceEquity.minus(openingStockValue);

      const _result = buildImportCycleBalanceResult({
        supplierBalance,
        stockOtwValue,
        dutyAgentBalance,
        transporterAgentBalance,
        loansBalance,
        cashBalance,
        bankBalance,
        assetBalance,
        directExpenseBalance,
        indirectExpenseBalance,
        generalExpenseBalance,
        governmentTaxesBalance,
        incomeBalance,
        liabilityBalance,
        profitBalance,
        equityTransactionBalance,
        apTransactionBalance,
        stockOnFloorValue,
        cogsBalance,
        consumptionBalance,
        productionBalance,
        payrollExpenseBalance,
        salaryAdvancesBalance,
        payrollLiabilitiesBalance,
        openingBalanceEquity,
        openingStockValue,
      });
      _setCached(_cacheKey, _result);
      res.json(_result);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}
