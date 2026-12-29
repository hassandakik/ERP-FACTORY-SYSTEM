/**
 * payrollCoreRoutes: PayrollPaymentSummaryPdf endpoints.
 */
import { loadFileDates } from "../../../lib/fileDates";
import { drawCompanyLogo, pdfBytes } from "../../../lib/pdfDocument";
import { createPdfTable } from "../../../lib/pdfTable";
import { contentDisposition } from "../../../lib/contentDisposition";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { payrollPaymentSummaryPdfInput } from "./payrollCoreSchemas";
import { eq, and, inArray } from "drizzle-orm";
import { factoryWorkers, factoryPayrolls, companies } from "@shared/schema";
import { getFactoryCompanyId } from "./_helpers";
import { minusMoney, plusMoney, toMoney } from "../../../lib/money";
import { getProductionBonusTotalsForPayrollIds } from "../../../services/payroll/productionBonusPayrollService";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerPayrollPaymentSummaryPdfRoutes(app: Express) {
  app.post(
    "/api/factory/payrolls/payment-summary-pdf",
    requireAuth,
    validateRequest(payrollPaymentSummaryPdfInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const { payrollIds } = req.body;
        if (!payrollIds?.length) return res.status(400).json({ message: "payrollIds required" });

        const payrollRows = await db
          .select()
          .from(factoryPayrolls)
          .where(and(eq(factoryPayrolls.companyId, companyId), inArray(factoryPayrolls.id, payrollIds)));
        if (!payrollRows.length) return res.status(404).json({ message: "No payroll records found" });

        const productionTotals = await getProductionBonusTotalsForPayrollIds(
          db,
          payrollRows.map((payroll) => payroll.id)
        );
        const workerIdList = [...new Set(payrollRows.map((payroll) => payroll.workerId))];
        const workerRows = await db
          .select({ id: factoryWorkers.id, fullName: factoryWorkers.fullName })
          .from(factoryWorkers)
          .where(inArray(factoryWorkers.id, workerIdList));
        const workerMap = new Map(workerRows.map((worker) => [worker.id, worker.fullName]));
        const [companyRow] = await db
          .select({ name: companies.name })
          .from(companies)
          .where(eq(companies.id, companyId));

        const printedOn = (await loadFileDates(req.session.userId)).day(new Date());
        const PDFDocument = (await import("pdfkit")).default;
        const doc = new PDFDocument({ margin: 40, size: "A4" });
        const bytes = pdfBytes(doc);

        if (drawCompanyLogo(doc)) doc.moveDown(0.5);
        doc
          .fontSize(11)
          .font("Helvetica")
          .text(companyRow?.name || "Company", { align: "center" });
        doc.fontSize(10).text("Payroll Payment Summary", { align: "center" }).moveDown(0.3);
        doc.fontSize(8).fillColor("#666666").text(`Generated: ${printedOn}`, { align: "center" });
        doc.moveDown(0.8);

        const periods = [...new Set(payrollRows.map((payroll) => `${payroll.periodStart} – ${payroll.periodEnd}`))];
        doc
          .fontSize(8)
          .fillColor("#333333")
          .text(`Period: ${periods.join(", ")}`);
        doc.moveDown(0.5);

        const signatureWidth = 81;
        const table = createPdfTable(doc, {
          columns: [
            { header: "Worker Name", width: 168 },
            { header: "Pres.", width: 37, align: "center" },
            { header: "Abs.", width: 37, align: "center" },
            { header: "Prod Bonus", width: 60, align: "right" },
            { header: "Other Bonus", width: 60, align: "right" },
            { header: "Net", width: 66, align: "right" },
            { header: "Signature", width: signatureWidth + 6, align: "center" },
          ],
          fontSize: 7,
          rowHeight: 20,
          paddingY: 6,
          header: { fill: "#1F3864", color: "#ffffff", height: 20 },
          stripe: "#f5f7fa",
        });
        const days = (value: number | null) => (value == null ? "—" : value.toFixed(value % 1 === 0 ? 0 : 1));

        let totalNet = 0;
        let totalProduction = 0;
        let totalOther = 0;
        payrollRows.forEach((payroll) => {
          const name = (workerMap.get(payroll.workerId) as string) || `Worker #${payroll.workerId}`;
          const present = payroll.presentDays != null ? Number(payroll.presentDays) : null;
          const absent = payroll.absentDays != null ? Number(payroll.absentDays) : null;
          const net = toMoney(payroll.netSalary).toNumber();
          const production = productionTotals.get(payroll.id)?.approved ?? 0;
          const other = Math.max(0, minusMoney(toMoney(payroll.bonuses).toNumber(), production));
          totalNet = plusMoney(totalNet, net);
          totalProduction = plusMoney(totalProduction, production);
          totalOther = plusMoney(totalOther, other);

          const { y, height } = table.row([
            name,
            days(present),
            days(absent),
            toMoney(production).toFixed(2),
            toMoney(other).toFixed(2),
            toMoney(net).toFixed(2),
          ]);
          const signatureY = y + height - 5;
          doc
            .moveTo(555 - signatureWidth, signatureY)
            .lineTo(550, signatureY)
            .strokeColor("#aaaaaa")
            .lineWidth(0.5)
            .stroke();
        });

        table.row(
          [
            "TOTAL",
            "",
            "",
            toMoney(totalProduction).toFixed(2),
            toMoney(totalOther).toFixed(2),
            toMoney(totalNet).toFixed(2),
          ],
          { fill: "#1F3864", color: "#ffffff", bold: true, gap: 2 }
        );
        doc.end();
        const pdf = await bytes;
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", contentDisposition("payment-summary.pdf", "inline"));
        res.send(pdf);
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );
}
