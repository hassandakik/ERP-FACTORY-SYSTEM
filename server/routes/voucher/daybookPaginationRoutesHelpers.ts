// Extracted from ./daybookPaginationRoutes.ts
import type { Request } from "express";

export const PAGE_SIZES = { defaultPageSize: 100, maxPageSize: 250 };
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type DaybookSortCursor = {
  sortDate: string;
  typeRank: number;
  sortId: number;
};

export type DaybookCursor = DaybookSortCursor & {
  total: number;
};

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
