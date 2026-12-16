// Extracted from ./factoryDaybookRoutes.ts
import { db } from "../../../db";
import { factoryBaleProducts, factoryBales } from "@shared/schema";
import { eq, inArray } from "drizzle-orm";
import { sumMoney, toMoney } from "../../../lib/money";
import type { FilteredDaybookRow } from "./factoryDaybookRoutesFilter";

type BaleEntry = { row: FilteredDaybookRow; weightKg: number };

function addBaleEntry(
  baleIdToEntry: Map<number, BaleEntry[]>,
  row: FilteredDaybookRow,
  b: { id: string; weightKg: string | number | null }
): void {
  const numId = parseInt(b.id, 10);
  if (!b.id || isNaN(numId) || String(numId) !== String(b.id)) return; // skip UUIDs / non-integers
  const entries = baleIdToEntry.get(numId);
  const entry = { row, weightKg: toMoney(b.weightKg).toNumber() };
  if (entries) entries.push(entry);
  else baleIdToEntry.set(numId, [entry]);
}

function collectBaleIdEntries(baleStockRows: FilteredDaybookRow[]): Map<number, BaleEntry[]> {
  const baleIdToEntry = new Map<number, BaleEntry[]>();
  for (const row of baleStockRows) {
    try {
      const meta = JSON.parse(row.metaJson || "{}");
      const bales = Array.isArray(meta.bales) ? meta.bales : [];
      for (const b of bales) addBaleEntry(baleIdToEntry, row, b);
    } catch {
      // Failure here is non-fatal and the surrounding flow continues deliberately.
    }
  }
  return baleIdToEntry;
}

export async function enrichFactoryDaybookBaleStockRows(
  filteredDaybookRows: FilteredDaybookRow[],
  companyId: number
): Promise<void> {
  const baleStockRows = filteredDaybookRows.filter((r) => r.txType === "BALE_STOCK_ENTRY");
  // Derive from bale IDs stored in metaJson
  if (baleStockRows.length > 0) {
    // Collect all bale IDs across all zero bale stock entries
    // Only integer IDs are valid — old entries may have stored UUIDs which Postgres rejects
    const baleIdToEntry = collectBaleIdEntries(baleStockRows);
    if (baleIdToEntry.size > 0) {
      const allBaleIds = Array.from(baleIdToEntry.keys());
      // Fetch costPerKg, productId, and articleCode for multi-level fallback
      const baleRecords = await db
        .select({
          id: factoryBales.id,
          costPerKg: factoryBales.costPerKg,
          productId: factoryBales.productId,
          articleCode: factoryBales.articleCode,
        })
        .from(factoryBales)
        .where(inArray(factoryBales.id, allBaleIds));

      // Build product production price map: by id (primary) and by articleCode (fallback)
      // Production price is what was spent to produce the bale — used for cost-side daybook entries.
      const productProductionPriceById = new Map<number, string>();
      const productProductionPriceByArticleCode = new Map<string, string>();
      const allProducts = await db
        .select({
          id: factoryBaleProducts.id,
          articleCode: factoryBaleProducts.articleCode,
          productionPrice: factoryBaleProducts.productionPrice,
        })
        .from(factoryBaleProducts)
        .where(eq(factoryBaleProducts.companyId, companyId));
      allProducts.forEach((p) => {
        productProductionPriceById.set(p.id, p.productionPrice || "0");
        if (p.articleCode) productProductionPriceByArticleCode.set(p.articleCode, p.productionPrice || "0");
      });

      // Accumulate value per daybook row id using productionPrice (per bale)
      const rowValues = new Map<number, string[]>();
      for (const baleRec of baleRecords) {
        const entries = baleIdToEntry.get(baleRec.id) || [];
        let val = toMoney(0);
        // primary: productId → productionPrice
        if (baleRec.productId) val = toMoney(productProductionPriceById.get(baleRec.productId));
        // fallback: articleCode → productionPrice
        if (val.isZero() && baleRec.articleCode)
          val = toMoney(productProductionPriceByArticleCode.get(baleRec.articleCode));
        for (const { row } of entries) {
          rowValues.set(row.id, [...(rowValues.get(row.id) || []), val.toString()]);
        }
      }

      // Patch the filteredDaybookRows in-place.
      // BALE_STOCK_ENTRY is always overwritten so old rows stored with
      // selling price are corrected to production price on the fly.
      for (const row of filteredDaybookRows) {
        if (row.txType === "BALE_STOCK_ENTRY") {
          const values = rowValues.get(row.id);
          const derived = values ? sumMoney(values) : null;
          if (derived && derived.gt(0)) {
            row.amountCurrency = String(derived.toFixed(2));
            row.amountUsd = String(derived.toFixed(2));
          }
        }
      }
    }
  }
}
