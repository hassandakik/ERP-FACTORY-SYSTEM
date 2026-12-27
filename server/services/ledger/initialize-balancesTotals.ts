// Extracted from server/routes/ledger/initialize-balances.ts
import { db } from "../../db";
import { companyStockValue } from "../inventory/stock-valuation/stockValuation";
import { MoneyDecimal, toMoney } from "../../lib/money";
import {
  employees,
  stockAdjustmentVouchers,
  stockAdjustmentItems,
  vouchers,
  salesItems,
  salaryAdvances,
} from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";

/** One company's row in the initialize-balances report. */
export type InitializeBalancesResult = {
  companyId: number;
  companyName: string;
  imbalance: number;
  accountCreated: boolean;
  accountUpdated?: boolean;
  accountCode?: string;
  accountName?: string;
  previousBalance?: string;
  openingBalance?: string;
  openingBalanceSide?: string;
  proposedOpeningBalance?: string;
  proposedOpeningBalanceSide?: string;
  message: string;
  components?: {
    assets: { name: string; value: number }[];
    liabilities: { name: string; value: number }[];
    totalAssets: number;
    totalLiabilities: number;
  };
};

/** Stock on floor, COGS, consumption, production, salary advances and payroll liabilities for one company. */
export async function loadCompanyStockAndPayrollBalances(companyId: number) {
  // 11. Stock on Floor
  // Wave 11: the one stock valuation (stockValuation.ts, SUM(total_value)).
  const stockOnFloorValue = Number(await companyStockValue(db, companyId));

  // 12. COGS
  const cogsData = await db
    .select({
      totalCost: salesItems.totalCost,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false)));

  const cogsBalance = cogsData.reduce((sum, item) => sum.plus(toMoney(item.totalCost)), new MoneyDecimal(0)).toNumber();

  // 12b. Consumption expense (from stock adjustment items)
  // Includes: pure Consumption vouchers AND Mixed voucher items with negative quantity
  const consumptionData = await db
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
        sql`(LOWER(${stockAdjustmentVouchers.adjustmentType}) = 'consumption' OR LOWER(${stockAdjustmentVouchers.adjustmentType}) = 'mixed')`
      )
    );

  const consumptionBalance = consumptionData
    .reduce((sum, item) => {
      const qty = toMoney(item.quantity).toNumber();
      const adjustmentType = (item.adjustmentType || "").toLowerCase();
      // Pure Consumption: always count (totalAmount is positive, represents consumed value)
      // Mixed: only count items with negative quantity (consumption items)
      if (adjustmentType === "consumption" || (adjustmentType === "mixed" && qty < 0)) {
        return sum.plus(toMoney(item.totalAmount).abs());
      }
      return sum;
    }, new MoneyDecimal(0))
    .toNumber();

  // 12c. Production balance (from stock adjustment items)
  // Includes: pure Production vouchers AND Mixed voucher items with positive quantity
  const productionData = await db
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
        sql`(LOWER(${stockAdjustmentVouchers.adjustmentType}) = 'production' OR LOWER(${stockAdjustmentVouchers.adjustmentType}) = 'mixed')`
      )
    );

  const productionBalance = productionData
    .reduce((sum, item) => {
      const qty = toMoney(item.quantity).toNumber();
      const adjustmentType = (item.adjustmentType || "").toLowerCase();
      // Pure Production: always count (totalAmount is positive, represents produced value)
      // Mixed: only count items with positive quantity (production items)
      if (adjustmentType === "production" || (adjustmentType === "mixed" && qty > 0)) {
        return sum.plus(toMoney(item.totalAmount));
      }
      return sum;
    }, new MoneyDecimal(0))
    .toNumber();

  // 14. Salary Advances
  const advancesData = await db
    .select({
      remainingBalance: salaryAdvances.remainingBalance,
    })
    .from(salaryAdvances)
    .where(and(eq(salaryAdvances.companyId, companyId), eq(salaryAdvances.fullyPaid, false)));

  const salaryAdvancesBalance = advancesData
    .reduce((sum, advance) => sum.plus(toMoney(advance.remainingBalance)), new MoneyDecimal(0))
    .toNumber();

  // 15. Payroll Liabilities
  const employeesData = await db
    .select({
      currentBalance: employees.currentBalance,
    })
    .from(employees)
    .where(and(eq(employees.companyId, companyId), isNull(employees.deletedAt)));

  const payrollLiabilitiesBalance = employeesData
    .reduce((sum, emp) => {
      const balance = toMoney(emp.currentBalance);
      return balance.gt(0) ? sum.plus(balance) : sum;
    }, new MoneyDecimal(0))
    .toNumber();

  return {
    stockOnFloorValue,
    cogsBalance,
    consumptionBalance,
    productionBalance,
    salaryAdvancesBalance,
    payrollLiabilitiesBalance,
  };
}
