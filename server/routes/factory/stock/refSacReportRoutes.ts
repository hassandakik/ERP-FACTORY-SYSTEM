import { loadCompanyExcelAppearance } from "../../../services/excelAppearanceSettings";
import { contentDisposition } from "../../../lib/contentDisposition";
import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { validateRequest, validatedInput, type RequestSchemas } from "../../../lib/validateRequest";
import { refSacReportFilters } from "@shared/factoryRefSacReports";
import { loadRefSacReport } from "../../../services/factory/ref-sac-report/refSacReport";
import { buildRefSacReportWorkbook } from "../../../services/factory/refSacReportWorkbook";
import { masterBaleRouteFailure } from "../master-bale/masterBaleRouteContext";

const input = { query: refSacReportFilters } satisfies RequestSchemas;

async function sendReport(req: Request, res: Response, includeSales: boolean) {
  try {
    const { query } = validatedInput(req, input);
    const report = await loadRefSacReport(req, query, includeSales);
    res.set("Cache-Control", "private, no-store");
    return res.json(report);
  } catch (error) {
    return masterBaleRouteFailure(res, error);
  }
}

async function sendExport(req: Request, res: Response, includeSales: boolean) {
  try {
    const { query } = validatedInput(req, input);
    const report = await loadRefSacReport(req, query, includeSales);
    const buffer = await buildRefSacReportWorkbook(report, await loadCompanyExcelAppearance(report.companyId));
    res.set({
      "Cache-Control": "private, no-store",
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": contentDisposition("factory-ref-sac-report.xlsx"),
      "Content-Length": String(buffer.byteLength),
    });
    return res.end(buffer);
  } catch (error) {
    return masterBaleRouteFailure(res, error);
  }
}

export function registerRefSacReportRoutes(app: Express) {
  app.get("/api/factory/stock-query-report/ref-sacs", requireAuth, validateRequest(input), (req, res) =>
    sendReport(req, res, true)
  );
  app.get("/api/factory/location-inventory/ref-sacs/report", requireAuth, validateRequest(input), (req, res) =>
    sendReport(req, res, false)
  );
  app.get("/api/factory/stock-query-report/ref-sacs/export/excel", requireAuth, validateRequest(input), (req, res) =>
    sendExport(req, res, true)
  );
  app.get(
    "/api/factory/location-inventory/ref-sacs/report/export/excel",
    requireAuth,
    validateRequest(input),
    (req, res) => sendExport(req, res, false)
  );
}
