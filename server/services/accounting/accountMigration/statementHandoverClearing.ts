import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { AccountMigrationConflict } from "./accountMigrationConflict";

export type StatementHandoverClearing = {
  sourceAccountId: number;
  destinationAccountId: number;
  basis: "properties-reporting-pair" | "intercompany-link";
};

/**
 * The handover clears through an existing, reconciled pair of Intercompany
 * accounts — never a new ad-hoc account. The Properties cutover registered
 * one verified migration-clearing pair per ERP company; elsewhere the pair is
 * the one active intercompany link between two Intercompany accounts of the
 * two companies.
 */
export async function resolveStatementHandoverClearing(
  tx: DbTransaction,
  sourceCompanyId: number,
  destinationCompanyId: number
): Promise<StatementHandoverClearing> {
  const pairs = await tx.execute<{ source: number; destination: number }>(sql`
    SELECT p.right_ledger_account_id AS source, p.left_ledger_account_id AS destination
      FROM public.properties_cutover_reporting_pairs p
     WHERE p.pair_kind='migration-clearing' AND p.erp_company_id=${sourceCompanyId}
       AND p.right_company_id=${sourceCompanyId} AND p.left_company_id=${destinationCompanyId}`);
  const links = await tx.execute<{ source: number; destination: number }>(sql`
    SELECT CASE WHEN l.source_company_id=${sourceCompanyId} THEN l.source_ledger_account_id ELSE l.dest_ledger_account_id END AS source,
           CASE WHEN l.source_company_id=${sourceCompanyId} THEN l.dest_ledger_account_id ELSE l.source_ledger_account_id END AS destination
      FROM public.intercompany_account_links l
      JOIN public.ledger_accounts a ON a.id=l.source_ledger_account_id AND a.company_id=l.source_company_id
      JOIN public.ledger_accounts b ON b.id=l.dest_ledger_account_id AND b.company_id=l.dest_company_id
     WHERE l.active AND a.account_type='Intercompany' AND b.account_type='Intercompany'
       AND a.active AND b.active AND a.deleted_at IS NULL AND b.deleted_at IS NULL
       AND ((l.source_company_id=${sourceCompanyId} AND l.dest_company_id=${destinationCompanyId})
         OR (l.source_company_id=${destinationCompanyId} AND l.dest_company_id=${sourceCompanyId}))`);
  if (pairs.rows.length > 1)
    throw new AccountMigrationConflict("More than one verified clearing pair exists; review the cutover registry.");
  const pair = pairs.rows[0];
  if (pair) {
    if (
      !links.rows.some(
        (row) => Number(row.source) === Number(pair.source) && Number(row.destination) === Number(pair.destination)
      )
    ) {
      throw new AccountMigrationConflict(
        "The verified clearing pair is not an active Intercompany link; review it before the handover."
      );
    }
    return {
      sourceAccountId: Number(pair.source),
      destinationAccountId: Number(pair.destination),
      basis: "properties-reporting-pair",
    };
  }
  if (links.rows.length !== 1) {
    throw new AccountMigrationConflict(
      links.rows.length === 0
        ? "No verified Intercompany clearing pair links these companies; register one before the handover."
        : "Several Intercompany clearing links join these companies; register the verified pair first."
    );
  }
  return {
    sourceAccountId: Number(links.rows[0].source),
    destinationAccountId: Number(links.rows[0].destination),
    basis: "intercompany-link",
  };
}
