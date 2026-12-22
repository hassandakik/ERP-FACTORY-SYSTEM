import type { DbTransaction } from "../../../db";
import { factoryBaleProducts, type factoryBales } from "@shared/schema";
import { and, eq } from "drizzle-orm";
type Bale = typeof factoryBales.$inferSelect;
export async function currentBaleCode(tx: DbTransaction, companyId: number, bale: Bale) {
  const [product] = bale.productId
    ? await tx
        .select({ articleCode: factoryBaleProducts.articleCode, code: factoryBaleProducts.code })
        .from(factoryBaleProducts)
        .where(and(eq(factoryBaleProducts.companyId, companyId), eq(factoryBaleProducts.id, bale.productId)))
        .limit(1)
    : [];
  const currentCode = bale.productId ? product?.articleCode || product?.code : bale.articleCode || bale.baleCode;
  return currentCode;
}
