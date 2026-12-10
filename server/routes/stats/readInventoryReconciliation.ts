import { sql } from "drizzle-orm";
import type { Request, Response } from "express";
import type { InventoryReconciliation, InventoryReconciliationRow } from "@shared/erpInventoryReconciliation";
import { db } from "../../db";
import { sumMoney } from "../../lib/money";
import { calculateHistoricalLocationInventory } from "../helpers/calculateHistoricalLocationInventory";
import { factoryBaleMirrorStockItemIds } from "../../services/accounting/perpetualInventory/factoryValuation";
import { ledgerCarriesStock } from "../../services/accounting/perpetualInventory/reportBasis";
import { normalizeInventoryReportDay, saleShortageEffect } from "./inventoryReconciliationMath";
import { readInventoryReconciliationSales } from "./inventoryReconciliationSales";
import { readInventoryReconciliationReceipts, verifiedReceiptShortageEffect } from "./inventoryReconciliationReceipts";

export async function sendInventoryReconciliation(req: Request, res: Response) {
  res.setHeader("Cache-Control", "private, no-store");
  const companyId = req.session.currentCompanyId;
  if (!companyId) return res.status(400).json({ message: "No company selected" });
  // It's a consistency check, not an override: never query a different tenant.
  if (req.query.expectedCompany !== String(companyId))
    return res.status(409).json({ message: "Selected company changed" });
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Beirut" }).format(new Date());
  const day = normalizeInventoryReportDay(req.query.day, today);
  if (!day) return res.status(400).json({ message: "Invalid inventory reconciliation date" });
  const previousDay = new Date(Date.parse(day + "T00:00:00Z") - 86_400_000).toISOString().slice(0, 10);
  const result = await db.transaction(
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
      for (const location of locations) {
        const before = new Map(
          (await calculateHistoricalLocationInventory(location, companyId, previousDay, tx)).map((row) => [
            row.stockItemId,
            row,
          ])
        );
        const after = new Map(
          (await calculateHistoricalLocationInventory(location, companyId, day, tx)).map((row) => [
            row.stockItemId,
            row,
          ])
        );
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
  return res.json(result);
}
