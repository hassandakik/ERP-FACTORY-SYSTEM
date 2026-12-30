/**
 * factoryInvoiceLoadingRoutes: InvoiceLoadingReport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { documentIdentityOrDefault } from "../../../services/companyDocumentIdentity";
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { sendHttpError } from "../../../lib/httpHandlers";
import { requireAuth } from "../../../auth";
import { buildSafeFilename, contentDisposition } from "../../../lib/contentDisposition";

import { getCompanyId } from "./_helpers";
import { buildLoadingSummary } from "../../../services/factory/invoice-loading/invoiceLoadingRecords";
import { renderInvoiceLoadingReportHtml } from "./reportHtml";
import { renderInvoiceLoadingReportPdf } from "./reportPdf";
import { registerInvoiceLoadingExcelExportRoute } from "./registerInvoiceLoadingExcelExportRoute";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerInvoiceLoadingReportRoutes(app: Express) {
  registerInvoiceLoadingExcelExportRoute(app);

  // GET /api/factory/invoices/:invoiceId/loading-report/export/pdf
  app.get(
    "/api/factory/invoices/:invoiceId/loading-report/export/pdf",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const invoiceId = parseId(req.params.invoiceId);

        if (invoiceId === null) return res.status(400).json({ message: "Invalid id" });
        if (isNaN(invoiceId)) return res.status(400).json({ message: "Invalid invoice ID" });

        const summary = await buildLoadingSummary(invoiceId, companyId);
        if (!summary) return res.status(404).json({ message: "Invoice not found" });

        res.vary("Accept");
        if (req.accepts(["html", "pdf"]) === "pdf") {
          const pdf = await renderInvoiceLoadingReportPdf(summary, await documentIdentityOrDefault(companyId));
          res.setHeader(
            "Content-Disposition",
            contentDisposition(buildSafeFilename([`invoice-${invoiceId}-loading-report`], "pdf"))
          );
          return res.type("application/pdf").send(pdf);
        }

        res.type("html").send(renderInvoiceLoadingReportHtml(summary, await documentIdentityOrDefault(companyId)));
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );
}
