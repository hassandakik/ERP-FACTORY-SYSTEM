import type { Express, Request, Response } from "express";
import { requireAuth } from "../../auth";
import { ContinuousCursorError } from "../../lib/continuousCursor";
import { sendHttpError } from "../../lib/httpHandlers";
import { wantsContinuousChunk } from "./daybookPaginationRoutesHelpers";
import { daybookDateRange } from "./daybookPaginationRoutesRequest";
import { hasLinkedOffloadReadSchema } from "../../services/intercompany/linked-offload-read-model/linkedOffloadReadModel";
import { visibleHistoricalPurchaseAdjustmentSql } from "../../services/intercompany/historicalPurchaseDaybook";
import { visibleLinkedReceiptJournalSql } from "./linkedOffloadDaybookSql";
import { daybookBaseCtes } from "./daybookPaginationRoutesSql";
import {
  applyDaybookRequestFilters,
  applyDaybookScopeFilters,
  daybookVoucherConditions,
  runDaybookPageQuery,
  runDaybookFacetQuery,
  runOfflineDaybookPagesQuery,
} from "./daybookPaginationQueries";
import { daybookOffloadConditions } from "../../services/voucher/daybookPaginationQueries";
import { runDaybookChunkQuery } from "../../services/voucher/runDaybookChunkQuery";
import type { DaybookBind, DaybookScope } from "./daybookPaginationModels";
import {
  daybookFacetExpression,
  daybookHeaderOrder,
  daybookHeaderWhere,
  parseDaybookHeaders,
} from "./daybookColumnFilterSql";
import { daybookColumnContract } from "@shared/daybookColumnHeaders";
import { retailTransferDaybookCteForUser } from "./retailTransferDaybookSql";
import { retailSupplierReceiptDaybookCteForUser } from "./retailSupplierReceiptDaybookSql";
import { visibleDaybookChargeSql } from "../../services/intercompany/retiredLocalChargeDaybook";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

/** The retail transfer and supplier receipt CTEs, for non-POS users without a cost-center filter. */
function daybookRetailCtes(scope: DaybookScope, voucherConditions: string[], bind: DaybookBind) {
  const { retailDocuments, current, isPos, ccRaw } = scope;
  if (!retailDocuments || !current || isPos || (ccRaw !== undefined && ccRaw !== "all")) {
    return { retailCte: undefined, receiptCte: undefined };
  }
  // Retail stock documents are never intercompany payments, and their row has no
  // optional/source_module columns for the retired-payment predicate to read.
  const retailConditions = voucherConditions.filter((condition) => condition !== visibleDaybookChargeSql);
  return {
    retailCte: retailTransferDaybookCteForUser(retailConditions, current, bind),
    receiptCte: retailSupplierReceiptDaybookCteForUser(retailConditions, current, bind),
  };
}

function invalidDaybookFacetRequest(query: Request["query"]) {
  const { headerField } = query;
  return (
    headerField !== undefined &&
    (!daybookColumnContract.isField(headerField) ||
      typeof query.headerSearch !== "string" ||
      query.headerSearch.length > 500 ||
      typeof query.headerOffset !== "string" ||
      !/^\d{1,7}$/.test(query.headerOffset))
  );
}

async function handleDaybook(req: Request, res: Response) {
  const companyId = req.session.currentCompanyId;
  if (!companyId) return sendNoCompanySelected(res);

  const { startDate, endDate } = daybookDateRange(req);
  const values: unknown[] = [companyId, startDate, endDate];
  const bind: DaybookBind = (value) => {
    values.push(value);
    return `$${values.length}`;
  };
  const voucherConditions = daybookVoucherConditions(req, companyId);
  const offloadConditions = daybookOffloadConditions();
  const filters = applyDaybookRequestFilters(req, voucherConditions, offloadConditions, values);
  const scope = await applyDaybookScopeFilters(req, res, companyId, { voucherConditions, offloadConditions }, values);
  if (!scope) return;
  const hideStockTransferAmountsParam = bind(scope.isPos);
  const direction = req.query.sortOrder === "asc" ? "ASC" : "DESC";
  const { retailCte, receiptCte } = daybookRetailCtes(scope, voucherConditions, bind);
  const resolveScopePosOffloadConditions = () =>
    !scope.isPos &&
    !offloadConditions.includes("FALSE") &&
    filters.statusFilter !== "optional" &&
    (scope.ccRaw === undefined || scope.ccRaw === "all");
  const linkedSchema = await hasLinkedOffloadReadSchema();
  if (linkedSchema) voucherConditions.push(visibleLinkedReceiptJournalSql, visibleHistoricalPurchaseAdjustmentSql);
  const includeLinkedOffloads = resolveScopePosOffloadConditions() && linkedSchema;
  const baseCtes = daybookBaseCtes(
    voucherConditions,
    offloadConditions,
    hideStockTransferAmountsParam,
    retailCte,
    receiptCte,
    includeLinkedOffloads,
    linkedSchema,
    filters.hideHistoricalOtw
  );
  const headers = parseDaybookHeaders(req.query.headerFilters);
  if (!headers) return res.status(400).json({ message: "Invalid Daybook column filters" });
  const headerField = req.query.headerField;
  if (invalidDaybookFacetRequest(req.query)) {
    return res.status(400).json({ message: "Invalid Daybook column value request" });
  }
  const where = daybookHeaderWhere(headers, bind, daybookColumnContract.isField(headerField) ? headerField : undefined);
  const displaySource = includeLinkedOffloads ? "display_rows" : "combined";
  const filteredCtes = `${baseCtes}, filtered AS (SELECT * FROM ${displaySource} WHERE ${where})`;
  const headerOrder = daybookHeaderOrder(headers);
  const input = {
    req,
    res,
    companyId,
    values,
    baseCtes: filteredCtes,
    direction,
    headerOrder,
  } as const;
  if (req.query.profile === "offline-pages") {
    const allowed = new Set(["profile", "pageSize", "startDate", "endDate", "sort", "sortOrder", "hideHistoricalOtw"]);
    const hasUnsupportedOfflineDaybookScope = () =>
      [...Object.keys(req.query)].some((key) => !allowed.has(key)) || req.query.sort !== req.query.sortOrder;
    if (hasUnsupportedOfflineDaybookScope())
      return res.status(400).json({ message: "Unsupported offline Daybook scope" });
    return runOfflineDaybookPagesQuery(input);
  }

  if (daybookColumnContract.isField(headerField)) {
    return runDaybookFacetQuery(input, {
      expression: daybookFacetExpression(headerField),
      search: String(req.query.headerSearch),
      offset: Number(req.query.headerOffset),
    });
  }

  if (wantsContinuousChunk(req)) {
    if (headerOrder) return res.status(400).json({ message: "Sorted Daybook export must use numbered pages" });
    return runDaybookChunkQuery(input, {
      ...filters,
      ...scope,
      startDate,
      endDate,
      headerFilters: daybookColumnContract.encode(headers),
    });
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
      return sendHttpError(res, error);
    }
  });
}
