// Extracted from ./daybookPaginationRoutes.ts
import type { Request } from "express";
import { parsePositiveInt } from "../../lib/listPagination";

export const DEFAULT_PAGE_SIZE = 100;
export const MAX_PAGE_SIZE = 250;
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type DaybookSortCursor = {
  sortDate: string;
  typeRank: number;
  sortId: number;
};

export type DaybookCursor = DaybookSortCursor & {
  total: number;
};

export function parsePagination(req: Request): {
  page: number;
  limit: number;
  offset: number;
} {
  const limit = Math.min(MAX_PAGE_SIZE, parsePositiveInt(req.query.limit ?? req.query.pageSize, DEFAULT_PAGE_SIZE));
  if (req.query.offset !== undefined) {
    const offset = Math.max(0, Number.parseInt(String(req.query.offset), 10) || 0);
    return { page: Math.floor(offset / limit) + 1, limit, offset };
  }
  const page = parsePositiveInt(req.query.page, 1);
  return { page, limit, offset: (page - 1) * limit };
}

export function wantsContinuousChunk(req: Request): boolean {
  return req.query.continuous === "1" || typeof req.query.cursor === "string";
}

export function normalizeDate(value: unknown): string | undefined {
  return typeof value === "string" && ISO_DATE.test(value) ? value : undefined;
}

export function isDaybookSortCursor(value: unknown): value is DaybookSortCursor {
  if (!value || typeof value !== "object") return false;
  const cursor = value as Partial<DaybookSortCursor>;
  return (
    typeof cursor.sortDate === "string" &&
    ISO_DATE.test(cursor.sortDate) &&
    Number.isInteger(cursor.typeRank) &&
    Number.isInteger(cursor.sortId)
  );
}

export function isDaybookCursor(value: unknown): value is DaybookCursor {
  if (!isDaybookSortCursor(value)) return false;
  const cursor = value as Partial<DaybookCursor>;
  return Number.isInteger(cursor.total) && Number(cursor.total) >= 0;
}
