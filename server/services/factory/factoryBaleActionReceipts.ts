import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import { auditLog } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";

export type Actor = { userId: string; username: string };
export const LOST_BATCH = "factory_bale_loss_batch";
export const STOCK_ACTION = "factory_bale_stock_action";
export const lossRow = z.object({
  reference: z.string(),
  baleId: z.number(),
  articleCode: z.string().nullish(),
  productName: z.string().nullish(),
  weightKg: z.string(),
  locationId: z.number(),
  locationName: z.string(),
  status: z.literal("LOST"),
});
export const lossReceipt = z.object({
  voucherNumber: z.string(),
  createdAt: z.string(),
  createdBy: z.string(),
  notes: z.string(),
  items: z.array(lossRow),
});
export const actionReceipt = z.object({
  reference: z.string(),
  status: z.literal("IN_STOCK"),
  locationId: z.number(),
  transferNumber: z.string().optional(),
});

export async function previousReceipt(tx: DbTransaction, companyId: number, tableName: string, requestId: string) {
  const [row] = await tx
    .select({ changes: auditLog.changes })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.companyId, companyId),
        eq(auditLog.tableName, tableName),
        eq(auditLog.recordIdentifier, requestId)
      )
    )
    .limit(1);
  return row?.changes as
    { input?: { new?: unknown }; receipt?: { new?: unknown }; items?: { new?: unknown } } | undefined;
}

export function assertReplayInput(previous: unknown, actual: unknown) {
  if (!isDeepStrictEqual(previous, actual)) {
    throw new HttpError(409, "This request ID belongs to a different stock operation.");
  }
}
