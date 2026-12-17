// Extracted from ./statementHandoverPreview.ts
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { AccountMigrationConflict } from "./accountMigrationConflict";

/**
 * Active intercompany links on the account (to a third company) move with it:
 * the handover re-creates each on the successor so future linked activity
 * reaches the destination. A link into the source or destination itself, or
 * one with an open request, must be resolved first.
 */
export async function handoverLinks(tx: DbTransaction, accountId: number, src: number, dest: number) {
  const rows = await tx.execute<{
    id: number;
    label: string | null;
    sourceCompanyId: number;
    sourceLedgerAccountId: number;
    destCompanyId: number;
    destLedgerAccountId: number;
    open: number;
    recipients: string[] | null;
  }>(sql`
    SELECT l.id, l.label, l.source_company_id AS "sourceCompanyId", l.source_ledger_account_id AS "sourceLedgerAccountId",
           l.dest_company_id AS "destCompanyId", l.dest_ledger_account_id AS "destLedgerAccountId",
           (SELECT count(*)::int FROM public.intercompany_payment_requests r WHERE r.link_id=l.id AND r.status='pending') AS open,
           (SELECT array_agg(u.user_id ORDER BY u.id) FROM public.intercompany_link_recipients u WHERE u.link_id=l.id) AS recipients
      FROM public.intercompany_account_links l
     WHERE l.active AND ${accountId} IN(l.source_ledger_account_id,l.dest_ledger_account_id) ORDER BY l.id`);
  for (const link of rows.rows) {
    const other = link.sourceLedgerAccountId === accountId ? link.destCompanyId : link.sourceCompanyId;
    if (other === src || other === dest)
      throw new AccountMigrationConflict(
        `Intercompany link #${link.id} joins the two handover companies; resolve it first.`
      );
    if (Number(link.open) > 0)
      throw new AccountMigrationConflict(
        `Intercompany link #${link.id} has open requests; settle them before the handover.`
      );
  }
  return rows.rows.map(({ open: _open, ...link }) => ({ ...link, recipients: link.recipients ?? [] }));
}
