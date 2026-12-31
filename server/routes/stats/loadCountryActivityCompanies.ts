// Extracted from ./statsCountryActivityRoutes.ts
import { addDays } from "@shared/factoryIntelligence/calendar";
import { getClientDate } from "../../lib/dateUtils";
import { pool } from "../../db";
import type { Request } from "express";
import { authorizedWholeCompanyAnalyticsIds } from "../../services/security/filterReportReadAccess";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";

export async function loadCountryActivityCompanies(_req: Request) {
  let startDateStr: string;
  let endDateStr: string;
  let days: number;

  if (_req.query.startDate && _req.query.endDate) {
    startDateStr = _req.query.startDate as string;
    endDateStr = _req.query.endDate as string;
    const start = new Date(startDateStr);
    const end = new Date(endDateStr);
    days = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
  } else {
    const rawDays = parseInt((_req.query.days as string) || "14");
    days = Math.min(Math.max(rawDays, 1), 90);
    endDateStr = getClientDate(_req);
    startDateStr = addDays(endDateStr, 1 - days);
  }

  // Membership alone is not permission to read another company’s analytics.
  const context = await getActiveCompanyPermissionContext(_req);
  const allowed = await authorizedWholeCompanyAnalyticsIds(_req, false);
  if (!allowed.length)
    return { startDateStr, endDateStr, days, companies: [] as { id: number; name: string; code: string }[] };
  const companiesResult = await runWithDatabaseScopeRuntimeContext(
    createTenantDatabaseScope(context.companyId, allowed, "authorized-companies"),
    () =>
      pool.query<{
        id: number;
        name: string;
        code: string;
      }>(
        `
        SELECT id, name, code
        FROM companies
        WHERE company_type = 'erp'
          AND active = true
          AND id = ANY($1::int[])
        ORDER BY name ASC
      `,
        [allowed]
      )
  );
  const companies = companiesResult.rows;
  return { startDateStr, endDateStr, days, companies };
}
