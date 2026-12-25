// Extracted from ./reportsClosingStockRoutes.ts
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireRole } from "../../auth";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { factoryBaleMirrorStockItemIds } from "../../services/accounting/perpetualInventory/factoryValuation";
import { countedStockRowValue } from "../../services/inventory/stock-valuation/stockValuation";
import { inventory, locations } from "@shared/schema";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export const TRANSFER_CLOSING_STOCK_RETIRED_MESSAGE =
  "Transferring closing stock to another company has been retired: it moved stock value with no journal in either company. Use stock documents or the opening inventory journal instead.";

export type StockTotal = { quantity: Decimal; totalValue: Decimal };

export const ZERO = new MoneyDecimal(0);

export const NO_STOCK: StockTotal = { quantity: ZERO, totalValue: ZERO };

/** Adds an exact quantity and value to a stock item's running total. */
export function addStock(target: Map<number, StockTotal>, stockItemId: number, quantity: Decimal, value: Decimal) {
  const existing = target.get(stockItemId) ?? NO_STOCK;
  target.set(stockItemId, {
    quantity: existing.quantity.plus(quantity),
    totalValue: existing.totalValue.plus(value),
  });
}

/** Total value over quantity, or 0 when there is no positive quantity. */
export function averageRate({ quantity, totalValue }: StockTotal): Decimal {
  return quantity.greaterThan(0) ? totalValue.dividedBy(quantity) : ZERO;
}

/**
 * Stock by item over every non-deleted location of the company (active or
 * inactive), each row valued as the stock valuation counts it
 * (countedStockRowValue: total_value of a row holding stock, never negative)
 * and bale-mirror items at zero value (the factory values those bales), so
 * the report totals equal companyStockValuation().total (wave 11).
 */
export async function countedInventoryByItem(
  companyId: number,
  itemIds?: number[],
  executor: import("../../db").DatabaseOrTransaction = db
): Promise<Map<number, StockTotal>> {
  const conditions = [eq(locations.companyId, companyId), isNull(locations.deletedAt)];
  if (itemIds) conditions.push(inArray(inventory.stockItemId, itemIds));
  const rows = await executor
    .select({
      stockItemId: inventory.stockItemId,
      quantity: inventory.quantity,
      totalValue: inventory.totalValue,
    })
    .from(inventory)
    .innerJoin(locations, eq(inventory.locationId, locations.id))
    .where(and(...conditions))
    .execute();
  const mirror = await factoryBaleMirrorStockItemIds(executor, companyId);
  const byItem = new Map<number, StockTotal>();
  for (const row of rows) {
    const value = mirror.has(row.stockItemId) ? ZERO : countedStockRowValue(row.quantity, row.totalValue);
    addStock(byItem, row.stockItemId, toMoney(row.quantity), value);
  }
  return byItem;
}

// The transfer is retired (410); the fields below are what tests/erp-stock-paths.test.ts
// and the retired client sent, accepted so the route keeps answering 410.
const transferClosingStockInput = {
  query: emptyQuery,
  body: z.union([
    z.undefined(),
    z.strictObject({ targetCompanyId: z.unknown().optional(), asOfDate: z.unknown().optional() }),
  ]),
} satisfies RequestSchemas;

export function registerClosingStockSummaryRoutes(app: Express) {
  // Closing Stock Summary - Current inventory values by stock group
  app.get("/api/reports/closing-stock-summary", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return sendNoCompanySelected(res);
      }

      // Get all stock groups for the company
      const allStockGroups = await storage.getAllStockGroups(companyId);

      // Get all stock items for the company
      const allStockItems = await storage.getAllStockItems(companyId);

      const inventoryByItem = await countedInventoryByItem(companyId);

      // Build stock groups summary
      const stockGroupSummary = allStockGroups
        .map((group) => {
          const groupItems = allStockItems.filter((item) => item.stockGroupId === group.id);

          let closing = NO_STOCK;
          for (const item of groupItems) {
            const invData = inventoryByItem.get(item.id);
            if (invData) {
              closing = {
                quantity: closing.quantity.plus(invData.quantity),
                totalValue: closing.totalValue.plus(invData.totalValue),
              };
            }
          }

          return {
            id: group.id,
            code: group.code,
            name: group.name,
            closingExact: closing,
            closing: {
              quantity: closing.quantity.toNumber(),
              rate: averageRate(closing).toNumber(),
              value: closing.totalValue.toNumber(),
            },
            itemCount: groupItems.length,
          };
        })
        .filter((g) => g.closingExact.quantity.greaterThan(0) || g.closingExact.totalValue.greaterThan(0));

      // Calculate grand totals
      const grandTotal = stockGroupSummary.reduce<StockTotal>(
        (sum, g) => ({
          quantity: sum.quantity.plus(g.closingExact.quantity),
          totalValue: sum.totalValue.plus(g.closingExact.totalValue),
        }),
        NO_STOCK
      );

      res.json({
        stockGroups: stockGroupSummary.map(({ closingExact: _closingExact, ...group }) => group),
        grandTotal: {
          quantity: grandTotal.quantity.toNumber(),
          rate: averageRate(grandTotal).toNumber(),
          value: grandTotal.totalValue.toNumber(),
        },
      });
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  // Transfer Closing Stock to Another Company as Opening Stock — retired (wave 11).
  // It copied one company's stock into another as opening stock with no journal
  // in either company, so after a perpetual-inventory cut-over it would part the
  // ledger from the sub-ledger. It is gone for every company; the read-only
  // closing-stock reports stay.
  app.post(
    "/api/reports/transfer-closing-stock",
    requireAuth,
    requireRole("Admin"),
    validateRequest(transferClosingStockInput),
    (_req, res) => {
      res.status(410).json({ code: "TRANSFER_CLOSING_STOCK_RETIRED", message: TRANSFER_CLOSING_STOCK_RETIRED_MESSAGE });
    }
  );
}
