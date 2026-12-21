// Extracted from ./productWriteRoutes.ts (article code generation and uniqueness for new products).
import { and, eq } from "drizzle-orm";
import { factoryBaleProducts } from "@shared/schema";
import { db } from "../../../db";
import { highestArticleNumber } from "./productWriteHelpers";

import { baleGrades, gradedPrefixes } from "@shared/baleArticleCodes";
import { companyBalePrefix } from "../../../services/factory/products/companyBalePrefix";

/** The product code derived from an article code: alphanumerics only, upper-cased, at most 50 characters. */
export function cleanProductCode(articleCode: string) {
  return articleCode
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .substring(0, 50);
}

/**
 * The first article code after the company's highest one for `prefix` whose
 * article code and cleaned code are both free, trying at most `maxAttempts`
 * numbers (the last candidate is returned when none is free).
 */
async function nextFreePrefixedArticleCode(companyId: number, prefix: string, maxAttempts: number) {
  let nextNum = (await highestArticleNumber(companyId, prefix)) + 1;
  let candidateCode = `${prefix}${String(nextNum).padStart(3, "0")}`;
  let attempts = 0;
  while (attempts < maxAttempts) {
    const candidateCodeClean = cleanProductCode(candidateCode);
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
  return candidateCode;
}

async function assignArticleCode(
  companyId: number,
  articleCode: string | null | undefined,
  grade: string | null | undefined
) {
  if (articleCode) return articleCode;
  const base = await companyBalePrefix(companyId);
  const prefix = baleGrades(base).find((option) => option.value === grade)?.prefix ?? base + "00";
  return nextFreePrefixedArticleCode(companyId, prefix, 100);
}

/**
 * Checks both articleCode AND code uniqueness within the company. Free codes
 * are kept (code becomes the cleaned article code); a taken code with a known
 * grade prefix is regenerated from that prefix; any other taken code is a conflict.
 */
async function reserveProductCodes(
  companyId: number,
  articleCode: string
): Promise<{ articleCode: string; code: string } | { conflict: true }> {
  const codeClean = cleanProductCode(articleCode);
  const [existingArticle] = await db
    .select({ id: factoryBaleProducts.id })
    .from(factoryBaleProducts)
    .where(and(eq(factoryBaleProducts.companyId, companyId), eq(factoryBaleProducts.articleCode, articleCode)));
  const [existingCode] = await db
    .select({ id: factoryBaleProducts.id })
    .from(factoryBaleProducts)
    .where(and(eq(factoryBaleProducts.companyId, companyId), eq(factoryBaleProducts.code, codeClean)));

  if (!existingArticle && !existingCode) {
    // Both are free — use the cleaned code
    return { articleCode, code: codeClean };
  }
  // Either articleCode or code is already taken — try to regenerate from the grade prefix
  const matchedPrefix = gradedPrefixes.find(
    (p) => articleCode.startsWith(p) && /^\d+$/.test(articleCode.slice(p.length))
  );
  if (!matchedPrefix) return { conflict: true };
  const regenerated = await nextFreePrefixedArticleCode(companyId, matchedPrefix, 200);
  return { articleCode: regenerated, code: cleanProductCode(regenerated) };
}

/**
 * The article code and product code for a new product: the requested article
 * code must be text; it is generated when absent, then checked for uniqueness.
 * The assigned article code is never empty, so the uniqueness check always runs.
 */
export async function resolveNewProductCodes(
  companyId: number,
  body: { articleCode?: unknown; grade?: string | null }
): Promise<{ error: { message: string; code?: string } } | { articleCode: string; code: string }> {
  const requestedArticleCode = body.articleCode;
  if (requestedArticleCode != null && typeof requestedArticleCode !== "string") {
    return { error: { message: "articleCode must be text", code: "PRODUCT_INVALID" } };
  }
  const articleCode = await assignArticleCode(companyId, requestedArticleCode, body.grade);
  const reserved = await reserveProductCodes(companyId, articleCode);
  if ("conflict" in reserved) {
    return { error: { message: "A product with this article code already exists" } };
  }
  return reserved;
}
