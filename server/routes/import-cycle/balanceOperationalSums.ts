// Extracted from ./balance.ts
import type Decimal from "decimal.js";
import type { stockAdjustmentItems, stockAdjustmentVouchers } from "@shared/schema";
import { sumMoney, toMoney } from "../../lib/money";

/** One consumption / production / mixed stock-adjustment line of the company. */
export type ImportCycleAdjustmentRow = {
  totalAmount: (typeof stockAdjustmentItems.$inferSelect)["totalAmount"];
  quantity: (typeof stockAdjustmentItems.$inferSelect)["quantity"];
  adjustmentType: (typeof stockAdjustmentVouchers.$inferSelect)["adjustmentType"];
};

// 12b. Consumption expense (from stock adjustment items)
// Includes: pure Consumption vouchers AND Mixed voucher items with negative quantity
// This represents inventory that was consumed (not sold) and is now an expense
export function sumImportCycleConsumption(adjustmentData: ImportCycleAdjustmentRow[], ZERO: Decimal) {
  return sumMoney(
    adjustmentData.map((item) => {
      const qty = toMoney(item.quantity);
      const adjustmentType = (item.adjustmentType || "").toLowerCase();
      // Pure Consumption: always count (totalAmount is positive, represents consumed value)
      // Mixed: only count items with negative quantity (consumption items)
      if (adjustmentType === "consumption" || (adjustmentType === "mixed" && qty.lessThan(0))) {
        return toMoney(item.totalAmount).abs();
      }
      return ZERO;
    })
  );
}

// 12c. Production balance (from stock adjustment items)
// Includes: pure Production vouchers AND Mixed voucher items with positive quantity
// Production INCREASES inventory (stockOnFloorValue goes up)
export function sumImportCycleProduction(adjustmentData: ImportCycleAdjustmentRow[], ZERO: Decimal) {
  return sumMoney(
    adjustmentData.map((item) => {
      const qty = toMoney(item.quantity);
      const adjustmentType = (item.adjustmentType || "").toLowerCase();
      // Pure Production: always count (totalAmount is positive, represents produced value)
      // Mixed: only count items with positive quantity (production items)
      if (adjustmentType === "production" || (adjustmentType === "mixed" && qty.greaterThan(0))) {
        return toMoney(item.totalAmount);
      }
      return ZERO;
    })
  );
}
