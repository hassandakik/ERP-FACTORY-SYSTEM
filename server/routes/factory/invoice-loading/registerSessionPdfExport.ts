// Extracted from ./session-reports.ts
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { buildSafeFilename, contentDisposition } from "../../../lib/contentDisposition";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { customerOrders, customers, factoryInvoiceLoadingSessions, factoryInvoiceLoadingBales } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { buildLoadingSummary, getCompanyId } from "./_helpers";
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

        const [session] = await db
          .select()
          .from(factoryInvoiceLoadingSessions)
          .where(
            and(eq(factoryInvoiceLoadingSessions.id, sessionId), eq(factoryInvoiceLoadingSessions.companyId, companyId))
          );

        if (!session) return res.status(404).json({ message: "Session not found" });

        const [sessionBales, invoice, invoiceSummary] = await Promise.all([
          db
            .select()
            .from(factoryInvoiceLoadingBales)
            .where(
              and(
                eq(factoryInvoiceLoadingBales.sessionId, sessionId),
                eq(factoryInvoiceLoadingBales.companyId, companyId)
              )
            )
            .orderBy(factoryInvoiceLoadingBales.scannedAt),
          db
            .select({
              invoiceNumber: customerOrders.invoiceNumber,
              orderDate: customerOrders.orderDate,
              customerName: customers.legalName,
              containerNumber: customerOrders.containerNumber,
              destination: customerOrders.destination,
            })
            .from(customerOrders)
            .leftJoin(customers, eq(customerOrders.customerId, customers.id))
            .where(eq(customerOrders.id, session.invoiceId))
            .then((r) => r[0]),
          buildLoadingSummary(session.invoiceId, companyId, sessionId),
        ]);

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
