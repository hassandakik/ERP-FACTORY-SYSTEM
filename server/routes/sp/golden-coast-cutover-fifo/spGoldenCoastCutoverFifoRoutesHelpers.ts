// Extracted from ./spGoldenCoastCutoverFifoRoutes.ts
import type { NextFunction, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { resultRows } from "../../../lib/queryResult";
import { requireSpCompany } from "../spHelpers";

export type DbLike = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

const RETIRED_GOLDEN_COAST_MUTATIONS: ReadonlyArray<{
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

function isRetiredGoldenCoastMutation(req: Request): boolean {
  if (req.baseUrl !== "/api/sp") return false;
  return RETIRED_GOLDEN_COAST_MUTATIONS.some(({ method, pattern }) => req.method === method && pattern.test(req.path));
}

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

export async function guardLegacyGoldenCoastMutation(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!isRetiredGoldenCoastMutation(req)) {
    next();
    return;
  }

  try {
    const companyId = await requireSpCompany(req, res);
    if (!companyId) return;
    if (!(await isGoldenCoastCompany(db, companyId))) {
      next();
      return;
    }
    res.status(410).json({
      code: "GC_LEGACY_POSTING_RETIRED",
      message: releaseDebtEnglish(
        "This Golden Coast legacy mutation is retired by the September 1 redesign. Legacy records remain readable, but production changes must use the replacement Golden Coast workflow."
      ),
    });
  } catch (error) {
    res.status(500).json({ message: getErrorMessage(error) });
  }
}
