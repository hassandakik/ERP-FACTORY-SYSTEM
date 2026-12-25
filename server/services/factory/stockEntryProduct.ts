import { factoryBaleProducts } from "@shared/schema";
import { sql, and, eq } from "drizzle-orm";
import type { DbTransaction } from "../../db";

/** A product for an item name the catalogue does not know, under the next free HMD00 article code. */
export async function createProductForItemTx(tx: DbTransaction, companyId: number, itemName: string) {
  const autoPrefix = "HMD00";
  const autoPrefixLen = autoPrefix.length;
  const [autoMaxResult] = await tx
    .select({
      maxNum: sql<number>`COALESCE(MAX(CAST(SUBSTRING(${factoryBaleProducts.articleCode} FROM ${autoPrefixLen + 1}) AS INTEGER)), 0)`,
    })
    .from(factoryBaleProducts)
    .where(
      and(
        eq(factoryBaleProducts.companyId, companyId),
        sql`${factoryBaleProducts.articleCode} LIKE ${autoPrefix + "%"}`,
        sql`SUBSTRING(${factoryBaleProducts.articleCode} FROM ${autoPrefixLen + 1}) ~ '^[0-9]+$'`
      )
    );
  let autoNextNum = (autoMaxResult?.maxNum || 0) + 1;
  let articleCode = `${autoPrefix}${String(autoNextNum).padStart(3, "0")}`;
  let autoAttempts = 0;
  while (autoAttempts < 100) {
    const [dupCheck] = await tx
      .select({ id: factoryBaleProducts.id })
      .from(factoryBaleProducts)
      .where(and(eq(factoryBaleProducts.companyId, companyId), eq(factoryBaleProducts.articleCode, articleCode)));
    if (!dupCheck) break;
    autoNextNum++;
    articleCode = `${autoPrefix}${String(autoNextNum).padStart(3, "0")}`;
    autoAttempts++;
  }
  const code = articleCode;

  const [newProduct] = await tx
    .insert(factoryBaleProducts)
    .values({
      companyId,
      code,
      articleCode,
      name: itemName,
      active: true,
    })
    .returning();
  return newProduct;
}
