// Extracted from ./registerBalesReimportRoutesPart1.ts
import type { Request } from "express";
import { assertStockImportAllowedTx } from "../../../services/factory/stockImportPolicy";
import {
  factoryBaleImportBatches,
  factoryBaleProducts,
  factoryBales,
  factoryCategories,
  factoryMixBatches,
  locations,
} from "@shared/schema";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import type {
  BaleImportRow,
  ImportedBaleCategory,
  ImportedBaleProduct,
  ReimportTx,
} from "./registerBalesReimportRoutesPart1Types";

/** Validates the sheet against the company's data and opens the import batch (inside the transaction). */
export async function registerBalesReimportRoutesPart1Step2(
  tx: ReimportTx,
  req: Request,
  companyId: number,
  rows: BaleImportRow[]
) {
  await assertStockImportAllowedTx(tx, companyId);
  const existingBarcodes = await tx
    .select({ referenceNumber: factoryBales.referenceNumber })
    .from(factoryBales)
    .where(eq(factoryBales.companyId, companyId));
  const existingRefSet = new Set(existingBarcodes.map((b) => b.referenceNumber));

  const duplicates = rows.filter((r) => existingRefSet.has(r.referenceNumber));
  if (duplicates.length > 0) {
    throw new Error(
      `These reference numbers already exist: ${duplicates
        .slice(0, 10)
        .map((d) => d.referenceNumber)
        .join(", ")}${duplicates.length > 10 ? ` and ${duplicates.length - 10} more` : ""}`
    );
  }

  const validLocIds = new Set<number>();
  const allLocs = await tx.select({ id: locations.id }).from(locations).where(eq(locations.companyId, companyId));
  allLocs.forEach((l) => validLocIds.add(l.id));

  const invalidLocRows = rows.filter((r) => r.erpLocationId && !validLocIds.has(r.erpLocationId));
  if (invalidLocRows.length > 0) {
    throw new Error(
      `Invalid location IDs found: ${invalidLocRows
        .map((r) => `${r.referenceNumber} (loc ${r.erpLocationId})`)
        .slice(0, 5)
        .join(", ")}`
    );
  }

  const allProducts = await tx.select().from(factoryBaleProducts).where(eq(factoryBaleProducts.companyId, companyId));
  const productByName = new Map<string, ImportedBaleProduct>(
    allProducts.map((p: ImportedBaleProduct) => [p.name.toLowerCase(), p] as const)
  );
  const productByArticle = new Map<string | undefined, ImportedBaleProduct>(
    allProducts.map((p: ImportedBaleProduct) => [p.articleCode?.toLowerCase(), p] as const)
  );

  const allCategories = await tx.select().from(factoryCategories).where(eq(factoryCategories.companyId, companyId));
  const categoryByName = new Map<string | undefined, ImportedBaleCategory>(
    allCategories.map((c: ImportedBaleCategory) => [c.name?.toLowerCase(), c] as const)
  );

  const [batch] = await tx
    .insert(factoryBaleImportBatches)
    .values({
      companyId,
      fileName: req.file?.originalname || "reimport.xlsx",
      baleCount: 0,
      errorCount: 0,
      totalWeightKg: "0",
      importedByUserId: String(req.session?.userId || ""),
      importedByName: req.session?.username || null,
      notes: "Bale reimport (original reference numbers)",
    })
    .returning();

  // Phase 19 C (F7/DI10): a mix-batch id from the sheet is kept only when the
  // mix is this company's, live and costed (cost per kg above zero);
  // any other id is dropped (the bale has no mix), and listed in the audit.
  const sheetMixIds = [...new Set(rows.map((r) => r.mixBatchId).filter((id): id is number => id != null))];
  const costedMixIds = new Set<number>(
    sheetMixIds.length === 0
      ? []
      : (
          await tx
            .select({ id: factoryMixBatches.id })
            .from(factoryMixBatches)
            .where(
              and(
                eq(factoryMixBatches.companyId, companyId),
                inArray(factoryMixBatches.id, sheetMixIds),
                isNull(factoryMixBatches.deletedAt),
                gt(factoryMixBatches.costPerKg, "0")
              )
            )
        ).map((mix) => mix.id)
  );
  const droppedMixBatchIds = sheetMixIds.filter((id) => !costedMixIds.has(id));

  return { productByName, productByArticle, categoryByName, batch, costedMixIds, droppedMixBatchIds };
}
