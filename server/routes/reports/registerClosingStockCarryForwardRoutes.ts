// Extracted from ./reportsClosingStockRoutes.ts
import { companyBusinessDate } from "../../services/accounting/companyBusinessDate";
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db";

import { requireAuth, requireRole } from "../../auth";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import {
  assertNoInventoryCutoverTx,
  sendInventoryCutoverRefusal,
} from "../../services/accounting/perpetualInventory/cutoverRefusal";
import {
  vouchers,
  containers,
  containerOffloads,
  containerOffloadItems,
  salesItems,
  stockAdjustmentVouchers,
  stockAdjustmentItems,
} from "@shared/schema";
import { toMoney } from "../../lib/money";
import { countedInventoryByItem, addStock } from "../../services/reports/closingStockSummaryData";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { carryForwardClosingStock } from "../../services/reports/carryForwardClosingStock";

// The handler passes asOfDate to new Date() when it is truthy.
const carryforwardClosingStockInput = {
  query: emptyQuery,
  body: z.strictObject({ asOfDate: z.union([z.string(), z.number()]).nullable().optional() }),
} satisfies RequestSchemas;

export function registerClosingStockCarryForwardRoutes(app: Express) {
  // Carry Forward Closing Stock to Opening Stock (same company)
  app.post(
    "/api/reports/carryforward-closing-stock",
    requireAuth,
    requireRole("Admin"),
    validateRequest(carryforwardClosingStockInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return sendNoCompanySelected(res);
        }

        // Wave 11: rewriting the opening stock is refused after the cut-over.
        await assertNoInventoryCutoverTx(db, companyId, "carryforward-closing-stock");

        const { asOfDate } = req.body;
        const targetDate = new Date(asOfDate || (await companyBusinessDate(companyId)));
        const targetDateStr = targetDate.toISOString().split("T")[0];

        // Current inventory of every non-deleted location, by stock item, valued
        // by total_value (the stock valuation policy).
        const aggregatedInventory = await closingInventoryAt(db, companyId, targetDate);
        if (aggregatedInventory.size === 0) {
          return res.status(400).json({ message: "No inventory found for the selected date" });
        }

        // Get all stock items for this company to update those with zero inventory
        res.json(await carryForwardClosingStock({ companyId, aggregatedInventory, targetDateStr }));
      } catch (error: unknown) {
        if (sendInventoryCutoverRefusal(res, error)) return;
        logger.error("Error carrying forward closing stock:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}

async function reverseLaterSales(
  executor: import("../../db").DatabaseOrTransaction,
  companyId: number,
  targetDate: Date
) {
  const targetDateStr = targetDate.toISOString().slice(0, 10);
  const aggregatedInventory = await countedInventoryByItem(companyId, undefined, executor);

  // Get sales items from vouchers AFTER the target date and add them back
  // (Sales reduce inventory, so we add them back to get historical inventory)
  const salesAfterDate = await executor
    .select({
      stockItemId: salesItems.stockItemId,
      quantity: salesItems.quantity,
      costPrice: salesItems.costPrice,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.optional, false),
        sql`${vouchers.voucherDate} > ${targetDateStr}`
      )
    )
    .execute();

  for (const sale of salesAfterDate) {
    const qty = toMoney(sale.quantity);
    addStock(aggregatedInventory, sale.stockItemId, qty, qty.times(toMoney(sale.costPrice)));
  }

  // Get stock adjustments AFTER the target date and reverse them
  // Production (positive qty) reduces historical inventory (subtract)
  return aggregatedInventory;
}
export async function closingInventoryAt(
  executor: import("../../db").DatabaseOrTransaction,
  companyId: number,
  targetDate: Date
) {
  const targetDateStr = targetDate.toISOString().slice(0, 10);
  const aggregatedInventory = await reverseLaterSales(executor, companyId, targetDate);
  // Consumption (negative qty) increases historical inventory (add back the consumed amount)
  const adjustmentsAfterDate = await executor
    .select({
      stockItemId: stockAdjustmentItems.stockItemId,
      quantity: stockAdjustmentItems.quantity,
      rate: stockAdjustmentItems.rate,
    })
    .from(stockAdjustmentItems)
    .innerJoin(stockAdjustmentVouchers, eq(stockAdjustmentItems.adjustmentId, stockAdjustmentVouchers.id))
    .innerJoin(vouchers, eq(stockAdjustmentVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.optional, false),
        sql`${vouchers.voucherDate} > ${targetDateStr}`
      )
    )
    .execute();

  for (const adj of adjustmentsAfterDate) {
    const qty = toMoney(adj.quantity);
    const val = qty.abs().times(toMoney(adj.rate));
    // Reverse the adjustment: subtract what was added (production), add back what was consumed
    addStock(aggregatedInventory, adj.stockItemId, qty.negated(), qty.greaterThanOrEqualTo(0) ? val.negated() : val);
  }

  // Get container offloads AFTER the target date and subtract them
  // (Container offloads add inventory, so we subtract them to get historical inventory)
  const offloadsAfterDate = await executor
    .select({
      stockItemId: containerOffloadItems.stockItemId,
      quantity: containerOffloadItems.quantity,
      rate: containerOffloadItems.rate,
    })
    .from(containerOffloadItems)
    .innerJoin(containerOffloads, eq(containerOffloadItems.offloadId, containerOffloads.id))
    .innerJoin(containers, eq(containerOffloads.containerId, containers.id))
    .where(and(eq(containers.companyId, companyId), sql`${containerOffloads.offloadedAt} > ${targetDate}`))
    .execute();

  for (const offload of offloadsAfterDate) {
    const qty = toMoney(offload.quantity);
    // Subtract offloaded items to reverse the inbound transaction
    addStock(aggregatedInventory, offload.stockItemId, qty.negated(), qty.times(toMoney(offload.rate)).negated());
  }

  // Filter out items with zero or negative quantities
  for (const [stockItemId, data] of Array.from(aggregatedInventory)) {
    if (data.quantity.lessThanOrEqualTo(0)) {
      aggregatedInventory.delete(stockItemId);
    }
  }

  return aggregatedInventory;
}
