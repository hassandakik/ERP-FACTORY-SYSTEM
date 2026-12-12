import { and, eq, inArray, or, sql } from "drizzle-orm";
import { baleLabelPrints, bales, factoryBales, factoryBaleProducts, pendingBarcodes, productionBales } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";

/**
 * A dedicated REF SAC reference must not also denote an existing ordinary
 * bale, production barcode, pending barcode or preprinted bale label in the
 * same company. Refuse to print on ambiguity, including historical rows.
 * Phase 5 uses this check for print, lookup and checkout; migration 0026
 * reserves the normalized numeric namespace for new ordinary identifiers.
 */
export async function assertRefSacLabelReferencesUnambiguous(
  tx: DbTransaction,
  companyId: number,
  references: string[]
) {
  if (!references.length) return;
  const codes = [...new Set(references.map((ref) => ref.replace("-", "")))];
  const [factory, production, legacy, pending, printed, products] = await Promise.all([
    tx.select({ id: factoryBales.id }).from(factoryBales)
      .where(and(eq(factoryBales.companyId, companyId),
        or(inArray(sql<string>`factory_ref_sac_normalize(${factoryBales.referenceNumber})`, codes), inArray(sql<string>`factory_ref_sac_normalize(${factoryBales.baleCode})`, codes)))).limit(1),
    tx.select({ id: productionBales.id }).from(productionBales)
      .where(and(eq(productionBales.companyId, companyId),
        or(inArray(sql<string>`factory_ref_sac_normalize(${productionBales.barcodeValue})`, codes), inArray(sql<string>`factory_ref_sac_normalize(${productionBales.baleCode})`, codes)))).limit(1),
    tx.select({ id: bales.id }).from(bales)
      .where(and(eq(bales.companyId, companyId), inArray(sql<string>`factory_ref_sac_normalize(${bales.barcode})`, codes))).limit(1),
    tx.select({ id: pendingBarcodes.id }).from(pendingBarcodes)
      .where(and(eq(pendingBarcodes.companyId, companyId), inArray(sql<string>`factory_ref_sac_normalize(${pendingBarcodes.barcode})`, codes))).limit(1),
    tx.select({ id: baleLabelPrints.id }).from(baleLabelPrints)
      .where(and(eq(baleLabelPrints.companyId, companyId), inArray(sql<string>`factory_ref_sac_normalize(${baleLabelPrints.referenceNumber})`, codes))).limit(1),
    tx.select({ id: factoryBaleProducts.id }).from(factoryBaleProducts)
      .where(and(eq(factoryBaleProducts.companyId, companyId), or(inArray(sql<string>`factory_ref_sac_normalize(${factoryBaleProducts.code})`, codes), inArray(sql<string>`factory_ref_sac_normalize(${factoryBaleProducts.articleCode})`, codes)))).limit(1),
  ]);
  if ([factory, production, legacy, pending, printed, products].some((rows) => rows.length)) {
    throw new HttpError(409, "A REF SAC reference conflicts with an existing factory barcode. Resolve the ambiguity before printing or selling.");
  }
}
