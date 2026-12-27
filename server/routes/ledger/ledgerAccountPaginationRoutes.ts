import type { Express, NextFunction, Request, Response } from "express";
import { and, eq, isNull, or, type SQL } from "drizzle-orm";
import { requireAuth } from "../../auth";

import { sendHttpError } from "../../lib/httpHandlers";
import { ledgerAccounts } from "@shared/schema";
import { punctuationInsensitiveSearch } from "../../lib/searchNormalization";
import { parseListPagination, wantsListPagination } from "../../lib/listPagination";
import { ledgerPostingLeafCondition } from "../../services/accounting/postableLedgerAccountPolicy";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { loadLedgerAccountsPage } from "../../services/ledger/loadLedgerAccountsPage";

const PAGE_SIZES = { defaultPageSize: 100, maxPageSize: 250 };

function applyPaginationHeaders(res: Response, total: number, page: number, limit: number, totalPages: number): void {
  res.setHeader("X-Total-Count", String(total));
  res.setHeader("X-Page", String(page));
  res.setHeader("X-Page-Size", String(limit));
  res.setHeader("X-Total-Pages", String(totalPages));
  res.setHeader("Access-Control-Expose-Headers", "X-Total-Count, X-Page, X-Page-Size, X-Total-Pages");
}

export function registerLedgerAccountPaginationRoutes(app: Express): void {
  app.get("/api/ledger-accounts", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    // Forms and account pickers still rely on the complete legacy array. The
    // native route owns only explicit page requests until each selector is upgraded.
    if (!wantsListPagination(req.query)) return next();

    try {
      const sessionCompanyId = req.session.currentCompanyId;
      const requestedCompanyId =
        typeof req.query.companyId === "string" ? Number.parseInt(req.query.companyId, 10) : undefined;
      const companyId = requestedCompanyId || sessionCompanyId;

      if (!companyId) return sendNoCompanySelected(res);
      if (requestedCompanyId && sessionCompanyId && requestedCompanyId !== sessionCompanyId) {
        return res.status(403).json({ message: "Access denied for selected company" });
      }

      const conditions: (SQL | undefined)[] = [
        eq(ledgerAccounts.companyId, companyId),
        isNull(ledgerAccounts.deletedAt),
      ];
      if (req.query.includeHidden !== "true") {
        conditions.push(eq(ledgerAccounts.isHidden, false));
      }

      const postingPicker = req.query.profile === "picker" || req.query.profile === "voucher-picker";
      if (postingPicker) conditions.push(ledgerPostingLeafCondition(companyId));

      filterByAccountType(req, conditions, postingPicker);

      const { page, limit, offset } = parseListPagination(req.query, PAGE_SIZES);
      const where = and(...conditions);
      const { total, totalPages, data } = await loadLedgerAccountsPage({ postingPicker, where, limit, offset });
      applyPaginationHeaders(res, total, page, limit, totalPages);
      return res.json({
        items: data,
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
      });
    } catch (error: unknown) {
      return sendHttpError(res, error);
    }
  });
}

function filterByAccountType(req: Request, conditions: (SQL | undefined)[], postingPicker: boolean) {
  const accountType = typeof req.query.accountType === "string" ? req.query.accountType.trim() : "";
  if (accountType) conditions.push(eq(ledgerAccounts.accountType, accountType));

  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  if (search) {
    conditions.push(
      postingPicker
        ? punctuationInsensitiveSearch(ledgerAccounts.name, search)
        : or(
            punctuationInsensitiveSearch(ledgerAccounts.name, search),
            punctuationInsensitiveSearch(ledgerAccounts.code, search)
          )
    );
  }
}
