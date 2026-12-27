/**
 * Closing-stock report routes.
 *
 * Current inventory value by stock group, plus the transfer / carry-forward
 * of closing stock and the per-group item breakdown. Extracted from
 * reportsRoutes.ts as a sub-registrar; behaviour is unchanged.
 */
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth } from "../../auth";

import { stockItems } from "@shared/schema";
import { registerClosingStockSummaryRoutes } from "./registerClosingStockSummaryRoutes";
import {
  NO_STOCK,
  averageRate,
  countedInventoryByItem,
  type StockTotal,
} from "../../services/reports/closingStockSummaryData";
export { TRANSFER_CLOSING_STOCK_RETIRED_MESSAGE } from "../../services/reports/closingStockSummaryData";
import { registerClosingStockCarryForwardRoutes } from "./registerClosingStockCarryForwardRoutes";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerReportsClosingStockRoutes(app: Express) {
  registerClosingStockSummaryRoutes(app);

  registerClosingStockCarryForwardRoutes(app);

  // Closing Stock Detail - Items in a stock group
  app.get("/api/reports/closing-stock-summary/:stockGroupId/items", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return sendNoCompanySelected(res);
      }

      const { stockGroupId } = req.params;

      // Get stock items in this group
      const groupItems = await db
        .select()
        .from(stockItems)
        .where(
          and(
            eq(stockItems.companyId, companyId),
            eq(stockItems.stockGroupId, parseInt(stockGroupId)),
            eq(stockItems.active, true)
          )
        )
        .execute();

      // Get inventory for these items from active locations
      const itemIds = groupItems.map((i) => i.id);

      const inventoryByItem =
        itemIds.length > 0 ? await countedInventoryByItem(companyId, itemIds) : new Map<number, StockTotal>();

      // Build items list
      const items = groupItems
        .map((item) => {
          const invData = inventoryByItem.get(item.id) ?? NO_STOCK;
          return {
            invData,
            row: {
              id: item.id,
              code: item.code,
              name: item.name,
              closing: {
                quantity: invData.quantity.toNumber(),
                rate: averageRate(invData).toNumber(),
                value: invData.totalValue.toNumber(),
              },
            },
          };
        })
        .filter(({ invData }) => invData.quantity.greaterThan(0) || invData.totalValue.greaterThan(0));

      // Calculate totals
      const totals = items.reduce<StockTotal>(
        (sum, { invData }) => ({
          quantity: sum.quantity.plus(invData.quantity),
          totalValue: sum.totalValue.plus(invData.totalValue),
        }),
        NO_STOCK
      );

      res.json({
        items: items.map(({ row }) => row),
        totals: {
          quantity: totals.quantity.toNumber(),
          rate: averageRate(totals).toNumber(),
          value: totals.totalValue.toNumber(),
        },
      });
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}
