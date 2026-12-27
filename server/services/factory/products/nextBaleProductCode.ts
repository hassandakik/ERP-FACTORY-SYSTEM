import { db } from "../../../db";
import { sql, and, eq } from "drizzle-orm";
import { factoryBaleProducts } from "@shared/schema";

interface NextBaleProductCodeInput {
  prefixLen: number;
  companyId: number;
  prefix: string;
}

export async function nextBaleProductCode({ prefixLen, companyId, prefix }: NextBaleProductCodeInput) {
  const [maxResult] = await db
    .select({
      maxNum: sql<number>`COALESCE(MAX(CAST(SUBSTRING(${factoryBaleProducts.articleCode} FROM ${prefixLen + 1}) AS INTEGER)), 0)`,
    })
    .from(factoryBaleProducts)
    .where(
      and(
        eq(factoryBaleProducts.companyId, companyId),
        sql`${factoryBaleProducts.articleCode} LIKE ${prefix + "%"}`,
        sql`SUBSTRING(${factoryBaleProducts.articleCode} FROM ${prefixLen + 1}) ~ '^[0-9]+$'`
      )
    );

  let nextNum = (maxResult?.maxNum || 0) + 1;
  let candidateCode = `${prefix}${String(nextNum).padStart(3, "0")}`;
  let attempts = 0;
  while (attempts < 100) {
    const candidateCodeClean = candidateCode
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase()
      .substring(0, 50);
    const [dupArticle] = await db
      .select({ id: factoryBaleProducts.id })
      .from(factoryBaleProducts)
      .where(and(eq(factoryBaleProducts.companyId, companyId), eq(factoryBaleProducts.articleCode, candidateCode)));
    const [dupCode] = await db
      .select({ id: factoryBaleProducts.id })
      .from(factoryBaleProducts)
      .where(and(eq(factoryBaleProducts.companyId, companyId), eq(factoryBaleProducts.code, candidateCodeClean)));
    if (!dupArticle && !dupCode) break;
    nextNum++;
    candidateCode = `${prefix}${String(nextNum).padStart(3, "0")}`;
    attempts++;
  }
  return { articleCode: candidateCode };
}
