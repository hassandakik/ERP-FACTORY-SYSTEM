// Extracted from ./factoryStockEntryHistoryPaginationRoutes.ts
import type { Request } from "express";
import { getClientDate } from "../../lib/dateUtils";
import { parsePositiveInt } from "../../lib/listPagination";

const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 250;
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

export function wantsPagination(req: Request): boolean {
  return (
    req.query.pagination === "1" ||
    req.query.page !== undefined ||
    req.query.limit !== undefined ||
    req.query.pageSize !== undefined ||
    req.query.offset !== undefined
  );
}

function parsePagination(req: Request): { page: number; limit: number; offset: number } {
  const requestedLimit = parsePositiveInt(req.query.limit ?? req.query.pageSize, DEFAULT_PAGE_SIZE);
  const limit =
    requestedLimit === SCREEN_FULL_LOAD_LIMIT ? SCREEN_FULL_LOAD_LIMIT : Math.min(MAX_PAGE_SIZE, requestedLimit);
  if (req.query.offset !== undefined) {
    const offset = Math.max(0, Number.parseInt(String(req.query.offset), 10) || 0);
    return { page: Math.floor(offset / limit) + 1, limit, offset };
  }
  const page = parsePositiveInt(req.query.page, 1);
  return { page, limit, offset: (page - 1) * limit };
}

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
} & ReturnType<typeof parsePagination>;

/** The toolbar scope and page of one paged history request (dates default to the client's today). */
export function readHistoryRequest(req: Request): HistoryRequest {
  const { query, session } = req;
  const userRole = String(session.currentRole || session.factoryRole || "");
  const today = getClientDate(req);
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return {
    isPrivileged: ["Admin", "Owner", "Manager", "Developer"].includes(userRole),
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
    ...parsePagination(req),
  };
}
