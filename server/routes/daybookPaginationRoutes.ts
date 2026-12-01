import type { Express, Request, Response } from "express";
import { requireAuth } from "../auth";
import { ContinuousCursorError } from "../lib/continuousCursor";
import { getErrorMessage } from "../lib/httpHandlers";
import { wantsContinuousChunk } from "./daybookPaginationRoutesHelpers";
import { daybookDateRange } from "./daybookPaginationRoutesRequest";
import { daybookBaseCtes } from "./daybookPaginationRoutesSql";
import {
  applyDaybookRequestFilters,
  applyDaybookScopeFilters,
  daybookOffloadConditions,
  daybookVoucherConditions,
  runDaybookChunkQuery,
  runDaybookPageQuery,
  type DaybookBind,
  type DaybookScope,
} from "./daybookPaginationQueries";
import { retailTransferDaybookCteForUser } from "./retailTransferDaybookSql";
import { retailSupplierReceiptDaybookCteForUser } from "./retailSupplierReceiptDaybookSql";
import { getActiveCompanyPermissionContext } from "../services/security/activeCompanyPermissionContext";

/** The retail transfer and supplier receipt CTEs, for non-POS users without a cost-center filter. */
function daybookRetailCtes(scope: DaybookScope, voucherConditions: string[], bind: DaybookBind) {
  const { retailDocuments, current, isPos, ccRaw } = scope;
  if (!retailDocuments || !current || isPos || (ccRaw !== undefined && ccRaw !== "all")) {
    return { retailCte: undefined, receiptCte: undefined };
  }
  return {
    retailCte: retailTransferDaybookCteForUser(voucherConditions, current, bind),
    receiptCte: retailSupplierReceiptDaybookCteForUser(voucherConditions, current, bind),
  };
}

async function handleDaybook(req: Request, res: Response) {
  const companyId = req.session.currentCompanyId;
  if (!companyId) return res.status(400).json({ message: "No company selected" });

  const { startDate, endDate } = daybookDateRange(req);
  const values: unknown[] = [companyId, startDate, endDate];
  const bind: DaybookBind = (value) => {
    values.push(value);
    return `$${values.length}`;
  };
  const voucherConditions = daybookVoucherConditions(req, companyId);
  const offloadConditions = daybookOffloadConditions();
  const filters = applyDaybookRequestFilters(req, voucherConditions, values);
  const scope = await applyDaybookScopeFilters(
    req,
    res,
    companyId,
    { voucherConditions, offloadConditions },
    values,
    getActiveCompanyPermissionContext
  );
  if (!scope) return;

  const hideStockTransferAmountsParam = bind(scope.isPos);
  const direction = req.query.sortOrder === "asc" ? "ASC" : "DESC";
  const { retailCte, receiptCte } = daybookRetailCtes(scope, voucherConditions, bind);
  const baseCtes = daybookBaseCtes(
    voucherConditions,
    offloadConditions,
    hideStockTransferAmountsParam,
    retailCte,
    receiptCte
  );
  const input = { req, res, companyId, values, baseCtes, direction } as const;

  if (wantsContinuousChunk(req)) {
    return runDaybookChunkQuery(input, { ...filters, ...scope, startDate, endDate });
  }
  return runDaybookPageQuery(input);
}

export function registerDaybookPaginationRoutes(app: Express): void {
  app.get("/api/daybook", requireAuth, async (req: Request, res: Response) => {
    try {
      return await handleDaybook(req, res);
    } catch (error: unknown) {
      if (error instanceof ContinuousCursorError) {
        return res.status(400).json({ message: error.message, code: error.code });
      }
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
