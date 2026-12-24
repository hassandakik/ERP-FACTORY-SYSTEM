import { sql } from "drizzle-orm";
import { defined } from "@shared/defined";
import type { InventoryReconciliation, InventoryReconciliationRow } from "@shared/erpInventoryReconciliation";
import { db } from "../../db";
import { sumMoney } from "../../lib/money";
import { calculateHistoricalInventoryByLocation } from "../../routes/helpers/calculateHistoricalLocationInventory";
import { factoryBaleMirrorStockItemIds } from "../accounting/perpetualInventory/factoryValuation";
import { ledgerCarriesStock } from "../accounting/perpetualInventory/reportBasis";
import { saleShortageEffect } from "./inventoryReconciliationMath";
import { readInventoryReconciliationSales } from "./inventoryReconciliationSales";
import { readInventoryReconciliationReceipts, verifiedReceiptShortageEffect } from "./inventoryReconciliationReceipts";

/** One location's stock rows by item; every requested location has an entry. */
function rowsByItem(stock: Awaited<ReturnType<typeof calculateHistoricalInventoryByLocation>>, location: number) {
  return new Map(defined(stock.get(location), "historical stock of the location").map((row) => [row.stockItemId, row]));
}

/** Read-only, repeatable-read reconciliation of one company's ERP day. The
 * caller has already validated the company and the day. */
export async function readInventoryReconciliation(
  companyId: number,
  day: string,
  previousDay: string
): Promise<InventoryReconciliation> {
  return db.transaction(
    async (tx) => {
      const empty = (status: InventoryReconciliation["status"]): InventoryReconciliation => ({
        day,
        companyId,
        status,
        rows: [],
        netEffectUsd: null,
      });
      const owner = await tx.execute(sql`SELECT id FROM companies WHERE id = ${companyId} AND company_type = 'erp'`);
      if (!owner.rows.length || (await ledgerCarriesStock(companyId, day, tx))) return empty("not-applicable");

      const sales = await readInventoryReconciliationSales(tx, companyId, day);
      const receipts = await readInventoryReconciliationReceipts(tx, companyId, day);
      const locations = [...new Set(sales.map((row) => row.location_id))];
      if (sales.length > 2000 || receipts.length > 2000 || locations.length > 24) return empty("too-large");
      const mirror = await factoryBaleMirrorStockItemIds(tx, companyId);
      const rows: InventoryReconciliationRow[] = [];
      const zero = { quantity: 0, totalValue: 0 };
      const stockBefore = await calculateHistoricalInventoryByLocation(locations, companyId, previousDay, tx);
      const stockAfter = await calculateHistoricalInventoryByLocation(locations, companyId, day, tx);
      for (const location of locations) {
        const before = rowsByItem(stockBefore, location);
        const after = rowsByItem(stockAfter, location);

        reconcileSaleShortages();

        function reconcileSaleShortages() {
          for (const row of sales) {
            if (row.location_id !== location || mirror.has(row.item_id)) continue;
            const effect = saleShortageEffect(
              before.get(row.item_id) ?? zero,
              after.get(row.item_id) ?? zero,
              row.quantity,
              row.moved
            );
            if (effect !== null)
              rows.push({
                id: `sale:${location}:${row.item_id}`,
                kind: "sale",
                code: row.code,
                name: row.name,
                location: row.location,
                reference: row.reference,
                effectUsd: effect,
              });
          }
        }
      }
      const counts = new Map<string, number>();
      for (const row of receipts) {
        const key = `${row.receipt_id}:${row.item_id}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      for (const row of receipts) {
        const key = `${row.receipt_id}:${row.item_id}`;
        if (mirror.has(row.item_id) || counts.get(key) !== 1) continue;
        const effect = verifiedReceiptShortageEffect(companyId, row);
        if (effect !== null)
          rows.push({
            id: `receipt:${key}`,
            kind: "receipt",
            code: row.code,
            name: row.name,
            location: row.location,
            reference: row.reference,
            effectUsd: effect,
          });
      }
      return {
        day,
        companyId,
        status: "available",
        rows,
        netEffectUsd: rows.length ? sumMoney(rows.map((row) => row.effectUsd)).toFixed(2) : null,
      } satisfies InventoryReconciliation;
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
}
