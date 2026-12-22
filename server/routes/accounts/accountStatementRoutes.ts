/**
 * Account statement & detail routes.
 *
 * Deleted-voucher listings, pre-period opening balances, statement PDF
 * rendering, and statement Excel export for a specific account. Extracted
 * from accountRoutes.ts as a sub-registrar; behaviour is unchanged.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { validateStatementDateRange } from "../../lib/accountStatementExportSafety";
import { requireAuth } from "../../auth";
import { HttpError } from "../../lib/httpError";
import { loadAgentOpeningBalance } from "../../services/accounting/balances/loadAgentOpeningBalance";
import { requireFactoryAgentStatementAccount } from "../../middleware/factoryAgentAccountScope";
import {
  registerAccountDeletedVoucherRoutes,
  registerAccountStatementPdfRoutes,
} from "./registerAccountDeletedVoucherAndPdfRoutes";
import { loadAccountStatementExportData } from "./loadAccountStatementExportData";
import { sendAccountStatementExcel } from "./sendAccountStatementExcel";

export function registerAccountStatementRoutes(app: Express) {
  registerAccountDeletedVoucherRoutes(app);

  const readAgentPrePeriodBalance = async (req: Request, res: Response) => {
    try {
      const accountType = req.params.type;
      const accountId = parseInt(req.params.id);
      const endDateRaw = req.query.endDate;
      const companyId = (req.path ?? "").toLowerCase().startsWith("/api/factory/agents/")
        ? req.session.factoryCompanyId || req.session.currentCompanyId
        : req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      if (isNaN(accountId)) return res.status(400).json({ message: "Invalid account ID" });
      if (endDateRaw !== undefined && typeof endDateRaw !== "string") {
        return res.status(400).json({ message: "endDate must be a single YYYY-MM-DD value" });
      }
      const endDate = endDateRaw;
      const endDateValidation = validateStatementDateRange(undefined, endDate);
      if (!endDateValidation.ok) return res.status(400).json({ message: endDateValidation.message });

      return res.json(await loadAgentOpeningBalance(companyId, accountType, accountId, endDate));
    } catch (error: unknown) {
      if (error instanceof HttpError) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  };
  app.get("/api/accounts/:type/:id/pre-period-balance", requireAuth, (req, res) => readAgentPrePeriodBalance(req, res));
  app.get(
    "/api/factory/agents/:type/:id/pre-period-balance",
    requireAuth,
    requireFactoryAgentStatementAccount,
    readAgentPrePeriodBalance
  );
  registerAccountStatementPdfRoutes(app);
  registerAccountStatementExcelRoutes(app);
}

function registerAccountStatementExcelRoutes(app: Express) {
  app.get("/api/accounts/statement/export-excel", requireAuth, async (req: Request, res: Response) => {
    try {
      const accountStatementExportDataResult = await loadAccountStatementExportData(req, res);
      if (accountStatementExportDataResult.done) return accountStatementExportDataResult.value;
      const {
        sheet,
        workbook,
        accountName,
        navyFill,
        allBorders,
        lightBlueFill,
        numFmt,
        enrichedRows,
        greyFill,
        totalDr,
        totalCr,
        closingBalanceSide2,
        closingBalance2,
        txRows,
        hdr,
      } = accountStatementExportDataResult;

      return await sendAccountStatementExcel(
        {
          enrichedRows,
          sheet,
          allBorders,
          greyFill,
          numFmt,
          totalDr,
          totalCr,
          navyFill,
          closingBalanceSide2,
          closingBalance2,
          lightBlueFill,
          workbook,
          txRows,
          accountName,
          hdr,
        },
        res
      );
    } catch (err: unknown) {
      if (err instanceof HttpError) return res.status(err.statusCode).json({ message: err.message });
      logger.error("Account statement Excel error:", { error: err });
      if (!res.headersSent) res.status(500).json({ message: getErrorMessage(err) });
    }
  });
}
