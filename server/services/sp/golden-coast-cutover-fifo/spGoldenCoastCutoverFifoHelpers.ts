import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { resultRows } from "../../../lib/queryResult";

export type DbLike = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export const RETIRED_GOLDEN_COAST_MUTATIONS: ReadonlyArray<{
  method: "POST" | "PATCH";
  pattern: RegExp;
}> = [
  { method: "POST", pattern: /^\/opening-stock\/?$/ },
  { method: "POST", pattern: /^\/sales\/?$/ },
  { method: "POST", pattern: /^\/sales\/[^/]+\/reverse\/?$/ },
  { method: "POST", pattern: /^\/offload\/?$/ },
  { method: "POST", pattern: /^\/offload\/[^/]+\/reverse\/?$/ },
  { method: "POST", pattern: /^\/prepaid\/?$/ },
  { method: "POST", pattern: /^\/containers\/?$/ },
  { method: "PATCH", pattern: /^\/containers\/[^/]+\/?$/ },
  { method: "POST", pattern: /^\/containers\/[^/]+\/cancel\/?$/ },
];

/**
 * A Golden Coast company is identified by its canonical Phase 2 partner-capital
 * roles, never by name. Phase 5 reuses this guard so both phases agree on which
 * Supplier Partner companies the Golden Coast redesign applies to.
 */
export async function isGoldenCoastCompany(conn: DbLike, companyId: number): Promise<boolean> {
  const rows = await conn.execute(sql`
    SELECT sub_type
    FROM ledger_accounts
    WHERE company_id = ${companyId}
      AND sub_type IN ('gc_partner_capital', 'gc_owner_capital')
      AND active = true
      AND deleted_at IS NULL
  `);
  const found = new Set(resultRows(rows).map((row) => String(row.sub_type)));
  return found.has("gc_partner_capital") && found.has("gc_owner_capital");
}
