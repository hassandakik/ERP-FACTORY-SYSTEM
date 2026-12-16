// Extracted from ./session-reports.ts
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { buildSafeFilename, contentDisposition } from "../../../lib/contentDisposition";
import { loadSessionReport } from "../../../services/factory/invoice-loading/loadSessionReport";
import { requireAuth } from "../../../auth";
import { getCompanyId } from "./_helpers";
import { renderSessionLoadingReportHtml } from "./reportHtml";
import { renderSessionLoadingReportPdf } from "./reportPdf";

export function registerSessionPdfExport(app: Express) {
  // GET /api/factory/invoice-loading-sessions/:sessionId/export/pdf
  app.get(
    "/api/factory/invoice-loading-sessions/:sessionId/export/pdf",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const sessionId = parseId(req.params.sessionId);

        if (sessionId === null) return res.status(400).json({ message: "Invalid id" });
        if (isNaN(sessionId)) return res.status(400).json({ message: "Invalid session ID" });

        const data = await loadSessionReport(sessionId, companyId);
        if (!data) return res.status(404).json({ message: "Session not found" });
        const { session, sessionBales, invoice, invoiceSummary } = data;
        const remainingBales = invoiceSummary?.invoiceBales.filter((b) => !b.loaded) ?? [];

        const pdfTitle = buildSafeFilename([invoice?.containerNumber, invoice?.customerName, invoice?.destination], "");
        const report = { pdfTitle, session, invoice, sessionBales, remainingBales };
        res.vary("Accept");
        if (req.accepts(["html", "pdf"]) === "pdf") {
          const pdf = await renderSessionLoadingReportPdf(report);
          res.setHeader(
            "Content-Disposition",
            contentDisposition(buildSafeFilename([`loading-session-${sessionId}`], "pdf"))
          );
          return res.type("application/pdf").send(pdf);
        }

        res.type("html").send(renderSessionLoadingReportHtml(report));
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
