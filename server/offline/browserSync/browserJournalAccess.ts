import type { PoolClient } from "pg";
import { PHASE9_JOURNAL_KIND } from "../../edge/journalEnvelope.mjs";
import type { Phase9JournalInputs } from "../../edge/journalEnvelope.mjs";
import { BrowserSyncRefusal, type PreparedOperation } from "./browserSyncApplyTypes";

type Event = PreparedOperation["event"];

/** Restrict the browser to the simple ledger case. Special or hidden accounts
 * need the live workflow (e.g. Golden Coast's confirmation and linked postings).
 * Lock account rows in the posting transaction so classifications cannot change
 * between this check and the central posting service. */
export async function assertBrowserJournalAccounts(client: PoolClient, event: Event): Promise<void> {
  const journal = event.payload.journal as Phase9JournalInputs;
  const ids = [...new Set(journal.entries.map((line) => line.accountId))];
  const result = await client.query(
    `SELECT id FROM ledger_accounts WHERE company_id = $1 AND id = ANY($2::int[])
      AND active = true AND deleted_at IS NULL AND is_hidden = false
      AND account_type IN ('Cash', 'Income', 'Expense', 'Direct Expense', 'Indirect Expense', 'Indirect Income')
      AND (sub_type IS NULL OR sub_type = '' OR
        (account_type = 'Cash' AND sub_type = 'Cash') OR
        (account_type = 'Income' AND sub_type = 'Sales'))
      ORDER BY id FOR SHARE`,
    [event.companyId, ids]
  );
  if (result.rows.length !== ids.length) throw new BrowserSyncRefusal("OFFLINE_BROWSER_JOURNAL_ACCOUNT_UNSUPPORTED", 422);
}

/** Browser journal receipt must reflect the actual journal, not merely an ID.
 * Any mismatch throws inside the existing apply transaction, rolling back
 * both business effects and receipt. Desktop behavior is left unchanged. */
export async function verifyBrowserJournal(client: PoolClient, event: Event, voucherId: number): Promise<void> {
  if (event.kind !== PHASE9_JOURNAL_KIND) return;
  const journal = event.payload.journal as Phase9JournalInputs;
  const expected = journal.entries.map((line) => ({
    account: line.accountId,
    debit: line.type === "DR" ? line.amount : "0",
    credit: line.type === "CR" ? line.amount : "0",
    narration: line.narration,
  }));
  const found = await client.query(
    `WITH expected AS (
       SELECT account, debit, credit, narration FROM jsonb_to_recordset($1::jsonb)
          AS x(account int, debit numeric, credit numeric, narration text)
     ), actual AS (
       SELECT ledger_account_id, COALESCE(debit_amount, 0), COALESCE(credit_amount, 0), narration
         FROM voucher_entries WHERE voucher_id = $2 AND company_id = $3
     )
     SELECT 1 FROM vouchers v WHERE v.id = $2 AND v.company_id = $3
       AND v.voucher_type = 'Journal' AND v.voucher_date = $4::date
       AND v.effective_date IS NOT DISTINCT FROM $5::date
       AND v.currency = 'USD' AND v.optional = false AND v.deleted_at IS NULL
       AND v.description IS NOT DISTINCT FROM $6::text
       AND v.total_amount = (SELECT SUM(debit) FROM expected)
       AND NOT EXISTS (SELECT * FROM expected EXCEPT ALL SELECT * FROM actual)
       AND NOT EXISTS (SELECT * FROM actual EXCEPT ALL SELECT * FROM expected)`,
    [JSON.stringify(expected), voucherId, event.companyId, journal.voucherDate, journal.effectiveDate, journal.notes]
  );
  if (found.rows.length !== 1) throw new BrowserSyncRefusal("OFFLINE_BROWSER_JOURNAL_RECEIPT_MISMATCH", 500);
}
