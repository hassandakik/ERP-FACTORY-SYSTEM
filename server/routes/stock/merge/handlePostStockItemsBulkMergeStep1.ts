// Extracted from ./bulk-merge.ts
import type { Request, Response } from "express";
import { db } from "../../../db";
import { stockItems, stockItemCodeAliases } from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";

export function handlePostStockItemsBulkMergeStep1(req: Request, res: Response) {
  const companyId = req.session.currentCompanyId;
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
  // `users.id` is a varchar UUID and `session.userId` is a string; the old
  // `: number` annotation was untrue and only survived because `req` was `any`.
  const userId = req.user?.id ?? req.session.userId ?? "";

  const pairs: { oldCode: string; keepCode: string }[] = req.body.pairs ?? [];
  if (!Array.isArray(pairs) || pairs.length === 0)
    return {
      done: true as const,
      value: res.status(400).json({ message: "pairs array is required and must not be empty" }),
    };
  if (pairs.length > 500)
    return { done: true as const, value: res.status(400).json({ message: "Maximum 500 pairs per request" }) };

  async function resolveItem(code: string) {
    const trimmed = code.trim().toUpperCase();
    const [direct] = await db
      .select()
      .from(stockItems)
      .where(
        and(
          eq(stockItems.companyId, companyId!),
          sql`UPPER(${stockItems.code}) = ${trimmed}`,
          isNull(stockItems.deletedAt)
        )
      )
      .limit(1);
    if (direct) return direct;
    const [aliasRow] = await db
      .select({ stockItemId: stockItemCodeAliases.stockItemId })
      .from(stockItemCodeAliases)
      .where(
        and(eq(stockItemCodeAliases.companyId, companyId!), sql`UPPER(${stockItemCodeAliases.aliasCode}) = ${trimmed}`)
      )
      .limit(1);
    if (!aliasRow) return null;
    const [fromAlias] = await db
      .select()
      .from(stockItems)
      .where(and(eq(stockItems.id, aliasRow.stockItemId), isNull(stockItems.deletedAt)))
      .limit(1);
    return fromAlias ?? null;
  }
  return { done: false as const, companyId, userId, pairs, resolveItem };
}
