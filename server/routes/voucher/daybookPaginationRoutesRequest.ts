// Extracted from ./daybookPaginationRoutes.ts
import { addDays } from "@shared/factoryIntelligence/calendar";
import { getClientDate } from "../../lib/dateUtils";
import { isRoleIn, MANAGEMENT_ROLES } from "@shared/roleGroups";
import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { userLocations } from "@shared/schema";
import { withLinkedPurchaseNarrations } from "../../services/intercompany/daybookLinkedPurchaseNarration";
import { withLegacyImportConsolidation } from "../../services/intercompany/daybook-legacy-import-consolidation/daybookLegacyImportConsolidation";
import {
  ContinuousCursorError,
  continuousCursorScope,
  decodeContinuousCursor,
  encodeContinuousCursor,
} from "../../lib/continuousCursor";
import { filterRoutineCorrection } from "../../services/accounting/operationalCorrectionVisibility";
import {
  getActiveCompanyPermissionContext,
  type ActiveCompanyPermissionContext,
} from "../../services/security/activeCompanyPermissionContext";
import { hasCostCenterErpPageAccess } from "../../middleware/costCenterErpPageAccess";
import {
  type DaybookCursor,
  isDaybookCursor,
  isDaybookSortCursor,
  normalizeDate,
} from "./daybookPaginationRoutesHelpers";

/** The requested date range, or the last 90 days when either end is missing or not an ISO date. */
export function daybookDateRange(req: Request): { startDate: string; endDate: string } {
  const startDate = normalizeDate(req.query.startDate);
  const endDate = normalizeDate(req.query.endDate);
  if (startDate && endDate) return { startDate, endDate };
  const today = getClientDate(req);
  return { startDate: addDays(today, -90), endDate: today };
}

/** A trimmed query string value, or "" when it is absent or not a string. */
export function queryText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Validates a cost center filter: the caller needs a managing role with cost
 * center access, and the id must be a positive integer. Sends the refusal and
 * returns null when it fails.
 */
export async function costCenterFilterId(
  req: Request,
  res: Response,
  ccRaw: unknown,
  current: ActiveCompanyPermissionContext | null
): Promise<number | null> {
  const context = current ?? (await getActiveCompanyPermissionContext(req));
  if (
    !isRoleIn(MANAGEMENT_ROLES, context.role) ||
    !(await hasCostCenterErpPageAccess(context.companyId, context.userId, context.role))
  ) {
    res.status(403).json({ message: "Cost center access required" });
    return null;
  }
  const ccId = Number(ccRaw);
  if (typeof ccRaw !== "string" || !Number.isSafeInteger(ccId) || ccId < 1) {
    res.status(400).json({ message: "Invalid cost center filter" });
    return null;
  }
  return ccId;
}

/** Locations assigned to a POS user in this company. */
export async function posAssignedLocationIds(
  userId: NonNullable<Request["user"]>["id"],
  companyId: number
): Promise<number[]> {
  const assignedLocations = await db
    .select({ locationId: userLocations.locationId })
    .from(userLocations)
    .where(and(eq(userLocations.userId, userId), eq(userLocations.companyId, companyId)));
  return assignedLocations.map((row) => row.locationId);
}

export interface DaybookChunkIdentity {
  companyId: number;
  retailDocuments: boolean;
  ccRaw: unknown;
  current: ActiveCompanyPermissionContext | null;
  startDate: string;
  endDate: string;
  voucherType: string;
  statusFilter: string;
  search: string;
  minAmount: number;
  maxAmount: number;
  isPos: boolean;
  locationIds: number[];
  direction: string;
  headerFilters: string | null;
  hideHistoricalOtw?: boolean;
}

/** Cursor scope binding a continuous chunk to every filter that shaped it. */
export function daybookChunkScope(identity: DaybookChunkIdentity): string {
  const { ccRaw, current, minAmount, maxAmount } = identity;
  return continuousCursorScope("erp-daybook", {
    companyId: identity.companyId,
    retailDocuments: identity.retailDocuments,
    costCenterId: typeof ccRaw === "string" ? ccRaw : null,
    transferUser: current?.userId ?? null,
    transferRole: current?.role ?? null,
    startDate: identity.startDate,
    endDate: identity.endDate,
    voucherType: identity.voucherType,
    statusFilter: identity.statusFilter,
    search: identity.search,
    minAmount: Number.isFinite(minAmount) ? minAmount : null,
    maxAmount: Number.isFinite(maxAmount) ? maxAmount : null,
    isPos: identity.isPos,
    locationIds: [...identity.locationIds].sort((a, b) => a - b),
    direction: identity.direction,
    headerFilters: identity.headerFilters,
    ...(identity.hideHistoricalOtw ? { hideHistoricalOtw: true } : {}),
  });
}

export function decodeDaybookCursor(scope: string, req: Request): DaybookCursor | null {
  if (typeof req.query.cursor !== "string" || !req.query.cursor.trim()) return null;
  const decoded = decodeContinuousCursor<unknown>(scope, req.query.cursor.trim());
  if (!isDaybookCursor(decoded)) throw new ContinuousCursorError();
  return decoded;
}

export async function sendDaybookChunk(
  req: Request,
  res: Response,
  chunk: { companyId: number; scope: string; cursor: DaybookCursor | null; limit: number; row: Record<string, unknown> }
) {
  const { row, cursor, scope } = chunk;
  const total = cursor?.total ?? Number(row.total || 0);
  const items = await withLegacyImportConsolidation(
    await withLinkedPurchaseNarrations(Array.isArray(row.items) ? row.items : [], chunk.companyId),
    chunk.companyId
  );
  const hasMore = row.has_more === true;
  const lastCursor = row.last_cursor;
  const nextCursor =
    hasMore && isDaybookSortCursor(lastCursor)
      ? encodeContinuousCursor(scope, { ...lastCursor, total } satisfies DaybookCursor)
      : null;

  res.setHeader("X-Total-Count", String(total));
  res.setHeader("Access-Control-Expose-Headers", "X-Total-Count");
  return res.json({
    items,
    summary: row?.summary ?? null,
    total,
    limit: chunk.limit,
    hasMore,
    nextCursor,
    asOf: new Date().toISOString(),
    routineViewFiltered: filterRoutineCorrection(chunk.companyId, req.session.currentRole),
  });
}

export async function sendDaybookPage(
  req: Request,
  res: Response,
  pageResult: { companyId: number; page: number; limit: number; row: Record<string, unknown> | undefined }
) {
  const { page, limit, row } = pageResult;
  const total = Number(row?.total || 0);
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  const items = await withLegacyImportConsolidation(
    await withLinkedPurchaseNarrations(Array.isArray(row?.items) ? row.items : [], pageResult.companyId),
    pageResult.companyId
  );
  res.setHeader("X-Total-Count", String(total));
  res.setHeader("X-Page", String(page));
  res.setHeader("X-Page-Size", String(limit));
  res.setHeader("X-Total-Pages", String(totalPages));
  res.setHeader("Access-Control-Expose-Headers", "X-Total-Count, X-Page, X-Page-Size, X-Total-Pages");
  return res.json({
    items,
    summary: row?.summary ?? null,
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1 && totalPages > 0,
    routineViewFiltered: filterRoutineCorrection(pageResult.companyId, req.session.currentRole),
  });
}
