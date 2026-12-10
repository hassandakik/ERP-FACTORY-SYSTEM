import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import {
  ReportSourceError,
  type ReportSourceDescriptor,
  type ReportSourceRequest,
  type ReportSourceRow,
} from "@shared/reportBuilder/dataSources";

export const INTERCOMPANY_LINK_DESCRIPTOR: ReportSourceDescriptor = {
  id: "intercompany-links",
  label: "Explicit reciprocal account links",
  basis: "current-state",
  notes:
    "Active configured ledger links only. Both endpoint companies must be in the authorized request; not a transaction matching result.",
  columns: [
    { key: "companyId", type: "integer", nullable: false },
    { key: "recordId", type: "integer", nullable: false },
    { key: "sourceAccountId", type: "integer", nullable: false },
    { key: "destinationCompanyId", type: "integer", nullable: false },
    { key: "destinationAccountId", type: "integer", nullable: false },
  ],
};

export async function readIntercompanyLinks(
  tx: DatabaseOrTransaction,
  request: ReportSourceRequest,
  companyId: number
): Promise<ReportSourceRow[]> {
  if (!request.recordIds?.length)
    throw new ReportSourceError("INVALID_REQUEST", "Explicit intercompany links required");
  const ids = sql.join(
    request.recordIds.map((id) => sql`${id}`),
    sql`, `
  );
  const companies = sql.join(
    request.companyIds.map((id) => sql`${id}`),
    sql`, `
  );
  const result = await tx.execute<ReportSourceRow>(sql`
    SELECT l.source_company_id AS "companyId", l.id AS "recordId", l.source_ledger_account_id AS "sourceAccountId",
      l.dest_company_id AS "destinationCompanyId", l.dest_ledger_account_id AS "destinationAccountId"
    FROM intercompany_account_links l
    JOIN ledger_accounts a ON a.id = l.source_ledger_account_id AND a.company_id = l.source_company_id AND a.deleted_at IS NULL
    JOIN ledger_accounts b ON b.id = l.dest_ledger_account_id AND b.company_id = l.dest_company_id AND b.deleted_at IS NULL
    WHERE l.active IS TRUE AND l.source_company_id = ${companyId} AND l.dest_company_id IN (${companies})
      AND l.source_company_id <> l.dest_company_id AND l.id IN (${ids})
    ORDER BY l.id LIMIT ${request.recordIds.length + 1}
  `);
  return result.rows;
}
