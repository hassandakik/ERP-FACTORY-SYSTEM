import { and, eq, inArray, or } from "drizzle-orm";
import { baleLabelPrints, bales, factoryBales, pendingBarcodes, productionBales } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";

/**
 * A dedicated REF SAC reference must not also denote an existing ordinary
 * bale, production barcode, pending barcode or preprinted bale label in the
 * same company. Refuse to print on ambiguity, including historical rows.
 * Phase 5 must repeat this check at POS lookup and reserve the prefix on
 * ordinary barcode creation before enabling REF SAC scans.
 */
export async function assertRefSacLabelReferencesUnambiguous(
  tx: DbTransaction,
  companyId: number,
  references: string[]
) {
  if (!references.length) return;
  const codes = [...new Set(references.flatMap((ref) => [ref, ref.toLowerCase()]))];
  const [factory, production, legacy, pending, printed] = await Promise.all([
    tx.select({ id: factoryBales.id }).from(factoryBales)
      .where(and(eq(factoryBales.companyId, companyId),
        or(inArray(factoryBales.referenceNumber, codes), inArray(factoryBales.baleCode, codes)))).limit(1),
    tx.select({ id: productionBales.id }).from(productionBales)
      .where(and(eq(productionBales.companyId, companyId),
        or(inArray(productionBales.barcodeValue, codes), inArray(productionBales.baleCode, codes)))).limit(1),
    tx.select({ id: bales.id }).from(bales)
      .where(and(eq(bales.companyId, companyId), inArray(bales.barcode, codes))).limit(1),
    tx.select({ id: pendingBarcodes.id }).from(pendingBarcodes)
      .where(and(eq(pendingBarcodes.companyId, companyId), inArray(pendingBarcodes.barcode, codes))).limit(1),
    tx.select({ id: baleLabelPrints.id }).from(baleLabelPrints)
      .where(and(eq(baleLabelPrints.companyId, companyId), inArray(baleLabelPrints.referenceNumber, codes))).limit(1),
  ]);
  if ([factory, production, legacy, pending, printed].some((rows) => rows.length)) {
    throw new HttpError(409, "A REF SAC reference conflicts with an existing bale barcode. No labels were prepared.");
  }
}
