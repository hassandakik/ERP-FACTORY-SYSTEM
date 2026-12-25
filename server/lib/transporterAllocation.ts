import { db, type DbTransaction } from "../db";
import { sql } from "drizzle-orm";
import { toMoney } from "./money";

/**
 * Fire-and-forget: checks which of the supplied ledger account IDs are
 * Loans-type and re-runs FIFO payment allocation for each one.
 * Errors are swallowed so a failure never breaks the calling voucher save.
 */
export async function autoReallocateLoansAccounts(
  companyId: number,
  ledgerAccountIds: (number | null | undefined)[]
): Promise<void> {
  const ids = [
    ...new Set(
      ledgerAccountIds.filter((id): id is number => typeof id === "number" && Number.isSafeInteger(id) && id > 0)
    ),
  ];
  if (!ids.length) return;

  const result = await db.execute(
    sql`SELECT id FROM ledger_accounts
        WHERE id = ANY(ARRAY[${sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `
        )}]::integer[])
          AND account_type = 'Loans'
          AND deleted_at IS NULL`
  );

  for (const row of result.rows as { id: number }[]) {
    await runFifoAllocation(companyId, row.id).catch(() => {
      // Best-effort re-allocation: one failing account must not stop the others; it is re-run on the next posting.
    });
  }
}

/** One account's rebuild is all or nothing, and two rebuilds of it never overlap. */
async function runFifoAllocation(companyId: number, accountId: number): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('loans-fifo-allocation'), ${accountId})`);
    await rebuildAllocationsTx(tx, companyId, accountId);
  });
}

async function rebuildAllocationsTx(tx: DbTransaction, companyId: number, accountId: number): Promise<void> {
  const entryRows = await tx.execute(sql`
    SELECT ve.id, ve.debit_amount, ve.credit_amount
    FROM voucher_entries ve
    JOIN vouchers v ON v.id = ve.voucher_id
    WHERE ve.ledger_account_id = ${accountId}
      AND v.company_id = ${companyId}
      AND v.deleted_at IS NULL
      AND (v.optional IS DISTINCT FROM true)
    ORDER BY v.voucher_date ASC, ve.id ASC
  `);

  const entries = entryRows.rows as Array<{
    id: number;
    debit_amount: string;
    credit_amount: string;
  }>;
  if (!entries.length) return;

  const creditEntries = entries
    .filter((e) => toMoney(e.credit_amount).toNumber() > 0)
    .map((e) => ({ id: e.id, remaining: toMoney(e.credit_amount).toNumber() }));

  const debitEntries = entries
    .filter((e) => toMoney(e.debit_amount).toNumber() > 0)
    .map((e) => ({ id: e.id, remaining: toMoney(e.debit_amount).toNumber() }));

  // Clear existing allocations for all entries in this account
  const allIds = entries.map((e) => e.id);
  await tx.execute(sql`
    DELETE FROM transporter_payment_allocations
    WHERE company_id = ${companyId}
      AND (
        credit_entry_id = ANY(ARRAY[${sql.join(
          allIds.map((id) => sql`${id}`),
          sql`, `
        )}]::integer[])
        OR debit_entry_id = ANY(ARRAY[${sql.join(
          allIds.map((id) => sql`${id}`),
          sql`, `
        )}]::integer[])
      )
  `);

  // FIFO distribution: oldest credits first
  const newAllocations: Array<{ debitId: number; creditId: number; amount: number }> = [];
  for (const debit of debitEntries) {
    let remaining = debit.remaining;
    for (const credit of creditEntries) {
      if (remaining < 0.005) break;
      if (credit.remaining < 0.005) continue;
      const alloc = Math.min(remaining, credit.remaining);
      newAllocations.push({ debitId: debit.id, creditId: credit.id, amount: alloc });
      remaining -= alloc;
      credit.remaining -= alloc;
    }
  }

  for (const a of newAllocations) {
    await tx.execute(sql`
      INSERT INTO transporter_payment_allocations
        (company_id, debit_entry_id, credit_entry_id, allocated_amount)
      VALUES (${companyId}, ${a.debitId}, ${a.creditId}, ${a.amount})
    `);
  }
}
