// Extracted from ./factoryStockEntryHistoryPaginationRoutes.ts
import { isRoleIn, MANAGEMENT_ROLES } from "@shared/roleGroups";
import type { Request } from "express";
import { getClientDate } from "../../lib/dateUtils";
import { parseListPagination, parsePositiveInt, type ListPagination } from "../../lib/listPagination";

const PAGE_SIZES = { defaultPageSize: 100, maxPageSize: 250 };
const SCREEN_FULL_LOAD_LIMIT = 9999;
export const GROUP_ORDER_SQL = `
  "stockEntryDate" DESC,
  "locationName" ASC NULLS LAST,
  "workerName" ASC NULLS LAST,
  "productName" ASC NULLS LAST,
  "erpLocationId" ASC NULLS LAST,
  "workerId" ASC NULLS LAST,
  "productId" ASC NULLS LAST,
  "articleCode" ASC NULLS LAST
`;

function parseCsvPositiveIds(value: unknown): number[] {
  if (typeof value !== "string" || !value.trim()) return [];
  const seen = new Set<number>();
  for (const raw of value.split(",")) {
    const parsed = Number.parseInt(raw.trim(), 10);
    if (Number.isFinite(parsed) && parsed > 0) seen.add(parsed);
  }
  return [...seen];
}

function parseCsvStrings(value: unknown): string[] {
  if (typeof value !== "string" || !value.trim()) return [];
  return [
    ...new Set(
      value
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
    ),
  ];
}

export function parseGroupConditions(query: Request["query"], bindValue: (value: unknown) => string): string[] | null {
  const conditions: string[] = [];
  if (query.workerId === "null") conditions.push("fb.finalized_by IS NULL");
  if (query.productId === "null") conditions.push("fb.product_id IS NULL");
  if (query.locationId === "null") conditions.push("fb.erp_location_id IS NULL");
  if (query.groupLabels === undefined) return conditions;

  let labels: unknown;
  try {
    labels = JSON.parse(String(query.groupLabels));
  } catch {
    return null;
  }
  if (
    !Array.isArray(labels) ||
    labels.length !== 3 ||
    labels.some((value) => value !== null && typeof value !== "string")
  )
    return null;

  const expressions = [
    "COALESCE(fw.full_name, fb.worker_name)",
    "COALESCE(fbp.name, fb.product_name, fb.article_code, 'Unknown')",
    "COALESCE(fbp.article_code, fb.article_code)",
  ];
  labels.forEach((label, index) => conditions.push(`${expressions[index]} IS NOT DISTINCT FROM ${bindValue(label)}`));
  return conditions;
}

type HistoryRequest = {
  isPrivileged: boolean;
  startDate: string;
  endDate: string;
  workerIds: number[];
  workerCategoryIds: number[];
  productIds: number[];
  locationIds: number[];
  categoryIds: number[];
  statuses: string[];
  search: string;
  includeUnassigned: boolean;
  lite: boolean;
} & Pick<ListPagination, "page" | "limit" | "offset">;

/** The toolbar scope and page of one paged history request (dates default to the client's today). */
export function readHistoryRequest(req: Request): HistoryRequest {
  const { query, session } = req;
  const userRole = String(session.currentRole || session.factoryRole || "");
  const today = getClientDate(req);
  // The screen's full load asks for exactly this many rows; any other size is capped as usual.
  const fullLoad = parsePositiveInt(query.limit ?? query.pageSize, 0) === SCREEN_FULL_LOAD_LIMIT;
  const { page, limit, offset } = parseListPagination(
    query,
    fullLoad ? { ...PAGE_SIZES, maxPageSize: SCREEN_FULL_LOAD_LIMIT } : PAGE_SIZES
  );
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return {
    isPrivileged: isRoleIn(MANAGEMENT_ROLES, userRole),
    startDate: text(query.startDate) || today,
    endDate: text(query.endDate) || today,
    workerIds: parseCsvPositiveIds(query.workerId),
    workerCategoryIds: parseCsvPositiveIds(query.workerCategoryId),
    productIds: parseCsvPositiveIds(query.productId),
    locationIds: parseCsvPositiveIds(query.locationId),
    categoryIds: parseCsvPositiveIds(query.categoryId),
    statuses: parseCsvStrings(query.status),
    search: text(query.search).trim(),
    includeUnassigned: query.includeUnassigned !== "false",
    lite: query.lite === "1",
    page,
    limit,
    offset,
  };
}
