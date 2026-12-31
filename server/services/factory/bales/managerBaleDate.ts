import type { Request } from "express";
import { sql } from "drizzle-orm";
import { DEFAULT_COMPANY_TIME_ZONE } from "@shared/companyTimeZone";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { DbTransaction } from "../../../db";
import { authorizeFactoryPageAccess } from "../../../lib/factoryAccessControl";
import { HttpError } from "../../../lib/httpError";
import { sqlArray } from "../../../lib/sqlArray";
import { productionBaleEligibleSql } from "../productionBaleScope";

// Stock Entry stores UTC clock values. Both the physical press and the
// currently assigned entry date must be today in the factory's timezone.
const zone = `COALESCE((SELECT NULLIF(timezone, '') FROM company_settings WHERE company_id = fb.company_id), '${DEFAULT_COMPANY_TIME_ZONE}')`;
const today = `(statement_timestamp() AT TIME ZONE ${zone})::date`;
const eligible = `(
  fb.stock_entry_date = ${today}
  AND ((fb.pressed_at AT TIME ZONE 'UTC') AT TIME ZONE ${zone})::date = fb.stock_entry_date
  AND ${productionBaleEligibleSql("fb")}
  AND NOT EXISTS (
    SELECT 1 FROM factory_settings fs WHERE fs.company_id = fb.company_id
    AND (fs.extra_settings->>'stockEntryTabEntryEnabled' = 'false'
      OR fs.extra_settings->>'stockEntryTabHistoryEnabled' = 'false')
  )
) IS TRUE`;

export async function baleDateEditSql(req: Request, companyId: number) {
  if (!hasRolePermission(req._activeCompanyPermissionContext?.role, "company.manager")) return "TRUE";
  const access = await authorizeFactoryPageAccess(req, "factory/stock-entry");
  if (!access.allowed || access.state.companyId !== companyId) return "FALSE";
  const hidden = access.state.hiddenTabs;
  if (hidden.includes("hide_tab_stockentry_entry") || hidden.includes("hide_tab_stockentry_history")) return "FALSE";
  return eligible;
}

export async function lockManagerDateSelection(tx: DbTransaction, req: Request, companyId: number, ids: number[]) {
  if (!hasRolePermission(req._activeCompanyPermissionContext?.role, "company.manager")) return;
  const permission = await baleDateEditSql(req, companyId);
  if (permission !== eligible) throw HttpError.coded(403, "BALE_DATE_LOCKED");
  // Lock before correcting details so competing edits cannot reuse today's date.
  const locked = await tx.execute(sql`
    SELECT fb.id FROM factory_bales fb
    WHERE fb.company_id = ${companyId} AND fb.id = ANY(${sqlArray(ids)})
      AND ${sql.raw(eligible)}
    ORDER BY fb.id FOR UPDATE OF fb
  `);
  if (locked.rows.length !== new Set(ids).size) throw HttpError.coded(403, "BALE_DATE_LOCKED");
}
