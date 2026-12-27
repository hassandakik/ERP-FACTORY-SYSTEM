/**
 * Shared lookups and query parsing for the factory staff-tracking routes,
 * split out of factoryStaffTrackingRoutes.ts to keep it under the
 * 900-line repository limit. Behaviour is unchanged.
 */
import type { Request } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "../../../db";
import { factoryUserProfiles } from "@shared/schema";
import type { PeriodType, TrackingPage } from "./factoryStaffTrackingValueHelpers";
import { isPrivilegedRole } from "../../../lib/privilegedRoles";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import {
  STAFF_TRACKING_HIDDEN_TAB_KEYS,
  PAGE_TYPES,
  PERIOD_TYPES,
  ISO_DATE,
} from "../../../services/factory/staff-tracking/factoryStaffTrackingQueries";

export function getFactoryCompanyId(req: Request): number | null {
  return resolveActiveCompanyId(req);
}

export async function canAccessTrackingPage(req: Request, companyId: number, page: TrackingPage): Promise<boolean> {
  const role = String(req.session.currentRole || req.user?.role || "");
  if (isPrivilegedRole(role)) return true;

  const userId = req.session.userId;
  if (!userId) return false;

  const [profile] = await db
    .select({ hiddenCostFields: factoryUserProfiles.hiddenCostFields })
    .from(factoryUserProfiles)
    .where(and(eq(factoryUserProfiles.companyId, companyId), eq(factoryUserProfiles.userId, userId)))
    .limit(1);

  return !(profile?.hiddenCostFields ?? []).includes(STAFF_TRACKING_HIDDEN_TAB_KEYS[page]);
}

export function parseTrackingQuery(req: Request): {
  page: TrackingPage;
  periodType: PeriodType;
  periodStart: string;
  periodEnd: string;
} | null {
  const page = String(req.query.page || "") as TrackingPage;
  const periodType = String(req.query.periodType || "") as PeriodType;
  const periodStart = String(req.query.periodStart || "");
  const periodEnd = String(req.query.periodEnd || "");
  if (!PAGE_TYPES.has(page) || !PERIOD_TYPES.has(periodType)) return null;
  if (!ISO_DATE.test(periodStart) || !ISO_DATE.test(periodEnd) || periodEnd < periodStart) return null;
  if (page === "production" && periodType !== "daily") {
    const from = new Date(periodStart + "T00:00:00Z");
    const to = new Date(periodEnd + "T00:00:00Z");
    const dayCount = (to.getTime() - from.getTime()) / 86400000 + 1;
    if (
      !Number.isInteger(dayCount) ||
      dayCount < 1 ||
      dayCount > 31 ||
      from.toISOString().slice(0, 10) !== periodStart ||
      to.toISOString().slice(0, 10) !== periodEnd
    )
      return null;
  }
  return { page, periodType, periodStart, periodEnd };
}
