/**
 * The shared writer of `voucher_entries` for flows that correct or build a
 * voucher's lines themselves.
 *
 * A new balanced voucher is posted by the engine (postBalancedVoucherTx), and
 * a whole edited voucher is replaced by replaceVoucherEntriesTx. Everything
 * else writes its lines through the functions here: each runs one statement on
 * the caller's transaction with the caller's values, in the caller's order.
 *
 * None of them checks that debits equal credits: many callers build a voucher
 * in steps, so it balances only at the end. The database's deferred balance
 * guard and the caller's own checks still apply.
 *
 * tests/direct-ledger-stock-writers.test.ts keeps new direct writes out of
 * every other module.
 */
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { voucherEntries, type VoucherEntry } from "@shared/schema";
import type { DbTransaction } from "../../../db";

export type NewVoucherEntry = typeof voucherEntries.$inferInsert;
export type VoucherEntryChanges = PgUpdateSetSource<typeof voucherEntries>;

type Inserter = Pick<DbTransaction, "insert">;
type Updater = Pick<DbTransaction, "update">;
type Deleter = Pick<DbTransaction, "delete">;

function insertStatement(tx: Inserter, lines: NewVoucherEntry | NewVoucherEntry[]) {
  const insert = tx.insert(voucherEntries);
  return Array.isArray(lines) ? insert.values(lines) : insert.values(lines);
}

/** Adds one line, or several in one statement. */
export async function insertVoucherEntriesTx(tx: Inserter, lines: NewVoucherEntry | NewVoucherEntry[]): Promise<void> {
  await insertStatement(tx, lines);
}

/** The same insert, returning the rows as stored. */
export async function insertVoucherEntriesReturningTx(
  tx: Inserter,
  lines: NewVoucherEntry | NewVoucherEntry[]
): Promise<VoucherEntry[]> {
  return await insertStatement(tx, lines).returning();
}

/** The same insert, returning only the new ids. */
export async function insertVoucherEntryIdsTx(
  tx: Inserter,
  lines: NewVoucherEntry | NewVoucherEntry[]
): Promise<{ id: number }[]> {
  return await insertStatement(tx, lines).returning({ id: voucherEntries.id });
}

/** Changes one line. */
export async function updateVoucherEntryTx(tx: Updater, entryId: number, changes: VoucherEntryChanges): Promise<void> {
  await tx.update(voucherEntries).set(changes).where(eq(voucherEntries.id, entryId));
}

/** Changes one line, only while it belongs to the voucher. */
export async function updateVoucherLineTx(
  tx: Updater,
  line: { id: number; voucherId: number },
  changes: VoucherEntryChanges
): Promise<void> {
  await tx
    .update(voucherEntries)
    .set(changes)
    .where(and(eq(voucherEntries.id, line.id), eq(voucherEntries.voucherId, line.voucherId)));
}

/** Changes one line, only while it belongs to the company's voucher. Returns false when it does not. */
export async function updateCompanyVoucherLineTx(
  tx: Updater,
  line: { id: number; companyId: number; voucherId: number },
  changes: VoucherEntryChanges
): Promise<boolean> {
  const updated = await tx
    .update(voucherEntries)
    .set(changes)
    .where(
      and(
        eq(voucherEntries.id, line.id),
        eq(voucherEntries.companyId, line.companyId),
        eq(voucherEntries.voucherId, line.voucherId)
      )
    )
    .returning({ id: voucherEntries.id });
  return updated.length === 1;
}

/** Makes the same change to several lines. */
export async function updateVoucherEntriesTx(
  tx: Updater,
  entryIds: number[],
  changes: VoucherEntryChanges
): Promise<void> {
  await tx.update(voucherEntries).set(changes).where(inArray(voucherEntries.id, entryIds));
}

/** Makes the same change to every line of a voucher. */
export async function updateLinesOfVoucherTx(
  tx: Updater,
  voucherId: number,
  changes: VoucherEntryChanges
): Promise<void> {
  await tx.update(voucherEntries).set(changes).where(eq(voucherEntries.voucherId, voucherId));
}

/** Turns an account line into an employee line, only while it still names that account. */
export async function moveAccountLineToEmployeeTx(
  tx: Updater,
  line: { entryId: number; ledgerAccountId: number },
  employeeId: number | null
): Promise<void> {
  await tx
    .update(voucherEntries)
    .set({ ledgerAccountId: null, employeeId })
    .where(and(eq(voucherEntries.id, line.entryId), eq(voucherEntries.ledgerAccountId, line.ledgerAccountId)));
}

/** Re-points lines to another account. Lines that name a customer take `customerId`; the others stay without one. */
export async function moveEntriesToAccountTx(
  tx: Updater,
  entryIds: number[],
  target: { ledgerAccountId: number; customerId: number | null }
): Promise<void> {
  await tx
    .update(voucherEntries)
    .set({ ledgerAccountId: target.ledgerAccountId, customerId: target.customerId })
    .where(and(inArray(voucherEntries.id, entryIds), isNotNull(voucherEntries.customerId)));
  await tx
    .update(voucherEntries)
    .set({ ledgerAccountId: target.ledgerAccountId })
    .where(and(inArray(voucherEntries.id, entryIds), isNull(voucherEntries.customerId)));
}

/** Deletes lines by id. */
export async function deleteVoucherEntriesTx(tx: Deleter, entryIds: number[]): Promise<void> {
  await tx.delete(voucherEntries).where(inArray(voucherEntries.id, entryIds));
}

/** Deletes every line of a voucher. */
export async function deleteLinesOfVoucherTx(tx: Deleter, voucherId: number): Promise<void> {
  await tx.delete(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));
}

/** Deletes every line of several vouchers; returns how many there were. */
export async function deleteLinesOfVouchersTx(tx: Deleter, voucherIds: number[]): Promise<number> {
  const deleted = await tx
    .delete(voucherEntries)
    .where(inArray(voucherEntries.voucherId, voucherIds))
    .returning({ id: voucherEntries.id });
  return deleted.length;
}

/** Deletes a voucher's lines on the given accounts, leaving its other lines. */
export async function deleteLinesOfVoucherOnAccountsTx(
  tx: Deleter,
  voucherId: number,
  ledgerAccountIds: number[]
): Promise<void> {
  await tx
    .delete(voucherEntries)
    .where(and(eq(voucherEntries.voucherId, voucherId), inArray(voucherEntries.ledgerAccountId, ledgerAccountIds)));
}
