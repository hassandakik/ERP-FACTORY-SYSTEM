/**
 * Named corrections of what a production bale is and who made it: product,
 * codes, name, grade, weight, reference, worker and stock entry date.
 *
 * None of them can change a bale's status, company, cost or place, and each
 * names the company, so an id from another company changes nothing.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { factoryBales } from "@shared/schema";
import type { DatabaseOrTransaction, DbTransaction } from "../../../db";
import { sqlArray } from "../../../lib/sqlArray";
import { editableProductBalesScope } from "../products/syncLinkedBaleProductName";
import type { FactoryBale, FactoryBaleKey, NewFactoryBale } from "./factoryBaleWrites";

/** What a bale is and who made it; never its status, company, cost or place. */
export type FactoryBaleDetails = Partial<
  Pick<
    NewFactoryBale,
    | "productId"
    | "baleCode"
    | "articleCode"
    | "productName"
    | "grade"
    | "weightKg"
    | "referenceNumber"
    | "finalizedBy"
    | "workerName"
    | "stockEntryDate"
  >
>;

/** Corrects details of the company's bales; returns the bales that changed. */
export async function correctFactoryBalesTx(
  tx: DbTransaction,
  bales: { companyId: number; baleIds: readonly number[] },
  details: FactoryBaleDetails
): Promise<FactoryBale[]> {
  if (bales.baleIds.length === 0) return [];
  return tx
    .update(factoryBales)
    .set({ ...details, updatedAt: new Date() })
    .where(and(eq(factoryBales.companyId, bales.companyId), inArray(factoryBales.id, [...bales.baleIds])))
    .returning();
}

/** Corrects details of one bale; undefined when the company has no such bale. */
export async function correctFactoryBaleTx(
  tx: DbTransaction,
  bale: FactoryBaleKey,
  details: FactoryBaleDetails
): Promise<FactoryBale | undefined> {
  const [updated] = await correctFactoryBalesTx(tx, { companyId: bale.companyId, baleIds: [bale.baleId] }, details);
  return updated;
}

/**
 * Carries a product change to its bales and returns how many changed. Bales
 * whose truck is posted keep the details they were invoiced with, unless the
 * caller asks for `includeInvoiced` (the Excel product import does).
 */
export async function correctProductFactoryBales(
  executor: DatabaseOrTransaction,
  product: { companyId: number; productId: number },
  details: FactoryBaleDetails,
  options: { includeInvoiced?: boolean } = {}
): Promise<number> {
  const scope = options.includeInvoiced
    ? and(eq(factoryBales.productId, product.productId), eq(factoryBales.companyId, product.companyId))
    : editableProductBalesScope(product.productId, product.companyId);
  const result = await executor
    .update(factoryBales)
    .set({ ...details, updatedAt: new Date() })
    .where(scope);
  return result.rowCount ?? 0;
}

/** Gives every bale of the merged products to the product that stays; returns how many moved. */
export async function mergeFactoryBaleProductsTx(
  tx: DbTransaction,
  input: { companyId: number; fromProductIds: number[]; to: { id: number; articleCode: string | null; name: string } }
): Promise<number> {
  const result = await tx.execute(sql`
    UPDATE factory_bales
       SET product_id = ${input.to.id}, article_code = ${input.to.articleCode}, product_name = ${input.to.name}
     WHERE product_id = ANY(${sqlArray(input.fromProductIds)}) AND company_id = ${input.companyId}
  `);
  return result.rowCount ?? 0;
}

/** Relabels a bale: the reference `from` becomes `to`. */
export async function relabelFactoryBaleTx(
  tx: DbTransaction,
  input: { companyId: number; from: string; to: string }
): Promise<void> {
  await tx
    .update(factoryBales)
    .set({ referenceNumber: input.to, updatedAt: new Date() })
    .where(and(eq(factoryBales.companyId, input.companyId), eq(factoryBales.referenceNumber, input.from)));
}
