import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import type { DbTransaction } from "../../../db";
import { z } from "zod";
import { emptyQuery, stringParam, type RequestSchemas } from "../../../lib/validateRequest";
import { factoryDaybookEntries } from "@shared/schema";

// entryId may be negative (a voucher-backed synthetic row); the handler parses it.
// The handler checks the reason itself; amounts go through String().
const numeric = z.union([z.string(), z.number()]);
export const editEntryInput = {
  params: z.strictObject({ entryId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    reason: z.string().optional(),
    description: z.string().optional(),
    amountCurrency: numeric.optional(),
    amountUsd: numeric.optional(),
    currencyCode: z.string().optional(),
    fxRateToUsd: numeric.optional(),
    txDate: z.string().optional(),
  }),
} satisfies RequestSchemas;
export function editValues({
  description,
  amountCurrency,
  amountUsd,
  currencyCode,
  fxRateToUsd,
  txDate,
}: z.infer<typeof editEntryInput.body>) {
  const updates: PgUpdateSetSource<typeof factoryDaybookEntries> = {};
  if (description !== undefined) updates.description = description;
  if (amountCurrency !== undefined) updates.amountCurrency = String(amountCurrency);
  if (amountUsd !== undefined) updates.amountUsd = String(amountUsd);
  if (currencyCode !== undefined) updates.currencyCode = currencyCode;
  if (fxRateToUsd !== undefined) updates.fxRateToUsd = String(fxRateToUsd);
  if (txDate !== undefined) updates.txDate = txDate;
  return updates;
}
export type SavedEntry = typeof factoryDaybookEntries.$inferSelect;
export type DraftEntry = Omit<typeof factoryDaybookEntries.$inferInsert, "id">;

/** The entry being edited; a voucher without one gets its entry here, in the edit's own transaction. */
export async function savedEntryTx(tx: DbTransaction, target: SavedEntry | DraftEntry): Promise<SavedEntry> {
  if ("id" in target) return target;
  const [inserted] = await tx.insert(factoryDaybookEntries).values(target).returning();
  return inserted;
}
