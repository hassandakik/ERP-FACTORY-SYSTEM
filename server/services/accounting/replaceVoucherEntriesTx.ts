/**
 * Replaces a voucher's lines with `entries`, touching only what changed.
 *
 * An edit used to delete every line and insert the new set. Lines the edit did
 * not change were rewritten too, so a voucher holding one protected line (for
 * example a Properties cutover line on a migrated credit account, see migration
 * 0055) could not be corrected at all. Now:
 *   - a new line equal to an existing one (every column but narration) keeps
 *     that row; only a changed narration is updated;
 *   - existing lines with no equal new line are deleted;
 *   - new lines with no equal existing line are inserted.
 * Returns every line of the voucher afterwards, kept rows first.
 */
import { and, eq, getTableColumns, inArray } from "drizzle-orm";
import { voucherEntries, type VoucherEntry } from "@shared/schema";
import type { DbTransaction } from "../../db";

type NewEntry = Omit<typeof voucherEntries.$inferInsert, "voucherId">;

/** Columns that are identity or managed by the database, never compared. */
const SKIPPED = new Set(["id", "voucherId", "companyId", "createdAt", "narration"]);
const COLUMNS = Object.entries(getTableColumns(voucherEntries)).filter(([key]) => !SKIPPED.has(key));

function normalize(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number" || (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim()))) {
    return String(Number(value));
  }
  return String(value);
}

function sameLine(existing: VoucherEntry, next: NewEntry): boolean {
  const before: Record<string, unknown> = existing;
  const after: Record<string, unknown> = next;
  return COLUMNS.every(([key, column]) => {
    // An omitted column with a database default takes that default on insert,
    // which is what the existing row already holds.
    if (after[key] === undefined && column.hasDefault) return true;
    return normalize(before[key]) === normalize(after[key]);
  });
}

export async function replaceVoucherEntriesTx(
  tx: DbTransaction,
  voucherId: number,
  entries: readonly NewEntry[]
): Promise<VoucherEntry[]> {
  const existing = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));
  const unmatched = [...existing];
  const kept: VoucherEntry[] = [];
  const toInsert: NewEntry[] = [];

  for (const entry of entries) {
    const index = unmatched.findIndex((row) => sameLine(row, entry));
    if (index < 0) {
      toInsert.push(entry);
      continue;
    }
    const [row] = unmatched.splice(index, 1);
    const narration = entry.narration ?? null;
    if ((row.narration ?? null) !== narration) {
      const [updated] = await tx
        .update(voucherEntries)
        .set({ narration })
        .where(eq(voucherEntries.id, row.id))
        .returning();
      kept.push(updated);
    } else {
      kept.push(row);
    }
  }

  if (unmatched.length > 0) {
    await tx.delete(voucherEntries).where(
      inArray(
        voucherEntries.id,
        unmatched.map((row) => row.id)
      )
    );
  }
  const inserted = toInsert.length
    ? await tx
        .insert(voucherEntries)
        .values(toInsert.map((entry) => ({ ...entry, voucherId })))
        .returning()
    : [];
  return [...kept, ...inserted];
}

/**
 * Moves one existing line of a voucher to another ledger account without
 * changing its amounts. The caller has already locked the voucher and checked
 * that the account is a valid posting target.
 */
export async function reassignVoucherEntryAccountTx(
  tx: DbTransaction,
  voucherId: number,
  entryId: number,
  ledgerAccountId: number
): Promise<void> {
  await tx
    .update(voucherEntries)
    .set({ ledgerAccountId })
    .where(and(eq(voucherEntries.id, entryId), eq(voucherEntries.voucherId, voucherId)));
}
