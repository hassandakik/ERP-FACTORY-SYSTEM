import { db } from "../../../db";
import { factoryBales } from "@shared/schema";
import { eq, and, gt } from "drizzle-orm";

/** Rows read per id-keyset batch while streaming the bale names workbook. */
export const BALE_NAMES_BATCH_SIZE = 1000;

export function readBaleNameBatch(companyId: number, afterId: number) {
  return db
    .select({
      id: factoryBales.id,
      baleCode: factoryBales.baleCode,
      referenceNumber: factoryBales.referenceNumber,
      category: factoryBales.category,
      grade: factoryBales.grade,
      productName: factoryBales.productName,
    })
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, companyId), gt(factoryBales.id, afterId)))
    .orderBy(factoryBales.id)
    .limit(BALE_NAMES_BATCH_SIZE);
}

export function readImportedBaleId(row: Record<string, unknown>) {
  return parseInt(String(row["ID (do not edit)"] ?? row["id"] ?? row["ID"] ?? ""), 10);
}
