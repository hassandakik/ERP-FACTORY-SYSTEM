import { and, eq, sql } from "drizzle-orm";
import { factoryBaleProducts } from "@shared/schema";
import { db } from "../../../db";

/** Other products of the company that already use this article code, or the code derived from it. */
export async function findProductCodeConflicts(candidate: string, companyId: number, id: number) {
  const candidateCode = candidate
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .substring(0, 50);
  const [articleConflict] = await db
    .select({ id: factoryBaleProducts.id })
    .from(factoryBaleProducts)
    .where(
      and(
        eq(factoryBaleProducts.companyId, companyId),
        eq(factoryBaleProducts.articleCode, candidate),
        sql`${factoryBaleProducts.id} != ${id}`
      )
    );
  const [codeConflict] = await db
    .select({ id: factoryBaleProducts.id })
    .from(factoryBaleProducts)
    .where(
      and(
        eq(factoryBaleProducts.companyId, companyId),
        eq(factoryBaleProducts.code, candidateCode),
        sql`${factoryBaleProducts.id} != ${id}`
      )
    );
  return { articleConflict, codeConflict };
}
