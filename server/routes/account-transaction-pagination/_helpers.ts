import type { Request, Response } from "express";
import { statementWindow } from "../helpers/statementWindow";
import { parseListPagination } from "../../lib/listPagination";
import type {
  DateContext,
  ContinuousWindow,
  StatementPage,
} from "../../services/account-transaction-pagination/_helpersTypes";
import { PAGE_SIZES } from "../../services/account-transaction-pagination/statementPages";

export function wantsContinuous(req: Pick<Request, "query">): boolean {
  return req.query.continuous === "1" || typeof req.query.cursor === "string";
}

export function parseContinuousWindow(req: Pick<Request, "query">): ContinuousWindow | undefined {
  if (!wantsContinuous(req)) return undefined;
  const token = typeof req.query.cursor === "string" && req.query.cursor.trim() ? req.query.cursor.trim() : undefined;
  return {
    limit: parseListPagination(req.query, { ...PAGE_SIZES, maxPageSize: 750 }).limit,
    token,
  };
}

/**
 * One end-date rule with the balance engine (wave 17 A): an explicit endDate
 * cuts the statement; without one it lists everything posted, like the
 * balance, and future-dated lines are flagged. It used to stop at the
 * client's today.
 */
export function dateContext(req: Request): DateContext {
  const { rawStart, effectiveEndDate, asOfDate, businessDate } = statementWindow(req);
  return { rawStart, effectiveEndDate, asOfDate, businessDate };
}

export function exposePaginationHeaders(res: Response, page: StatementPage): void {
  res.setHeader("X-Total-Count", String(page.total));
  res.setHeader("X-Page", String(page.page));
  res.setHeader("X-Page-Size", String(page.limit));
  res.setHeader("X-Total-Pages", String(page.totalPages));
  res.setHeader("Access-Control-Expose-Headers", "X-Total-Count, X-Page, X-Page-Size, X-Total-Pages");
}
