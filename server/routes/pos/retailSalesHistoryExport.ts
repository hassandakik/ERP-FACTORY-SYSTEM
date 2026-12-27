/** Complete, company-scoped Retail sale-history export. Never export a capped search result. */
import { contentDisposition } from "../../lib/contentDisposition";
import { requireRetailLocationScope } from "./retailLocationAccess";
import type { Express } from "express";
import { inArray } from "drizzle-orm";
import { retailSalesHistoryHeaderContract } from "@shared/retailSalesHistoryHeaderFilters";
import { validHistoryTimeZone } from "./retailSalesHistoryHeaderQuery";
import { retailPosSales } from "@shared/schema";
import { requireAuth } from "../../auth";
import { getErrorMessage } from "../../lib/httpHandlers";
import { toCsv } from "../../services/retail/retailVariantReports";
import { ensureCompanyLocation, requireRetailCompany } from "./retailPosContext";
import { retailSaleFilterSchema } from "./retailSaleSearchParsing";
import {
  exportConditions,
  loadExportRows,
  TOO_MANY_ROWS,
  CSV_COLUMNS,
} from "../../services/pos/retailSalesHistoryExport";

export function registerRetailSalesHistoryExport(app: Express): void {
  app.get("/api/pos/retail/sales/export.csv", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const filters = retailSaleFilterSchema.parse(req.query);
      const scope = await requireRetailLocationScope(req, res, companyId, filters.locationId);
      if (!scope) return;
      if (filters.locationId) await ensureCompanyLocation(companyId, filters.locationId);
      const built = exportConditions(companyId, filters);
      if ("error" in built) return res.status(400).json({ message: built.error });
      if (scope.locations) built.conditions.push(inArray(retailPosSales.locationId, scope.locations));
      const headers = retailSalesHistoryHeaderContract.parse(req.query.headerFilters);
      if (!headers) return res.status(400).json({ message: "Invalid column filters" });
      const timeZone = validHistoryTimeZone(req.query.timeZone);
      if (!timeZone) return res.status(400).json({ message: "Invalid time zone" });
      const rows = await loadExportRows(built.conditions, headers, timeZone);
      if (!rows) return res.status(413).json({ message: TOO_MANY_ROWS });
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", contentDisposition("retail-sales-history.csv"));
      return res.send(toCsv(rows, CSV_COLUMNS));
    } catch (error) {
      return res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}
