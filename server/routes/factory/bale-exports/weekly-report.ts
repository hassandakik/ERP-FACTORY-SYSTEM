/**
 * factoryBaleExportRoutes: FactoryWeeklyReportExport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { createCompanyPdf } from "../../../services/companyPdf";
import { PDF } from "@shared/reportColors";
import { drawCompanyHeading, streamPdf } from "../../../lib/pdfDocument";
import { createPdfTable } from "../../../lib/pdfTable";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { requireAuth } from "../../../auth";
import { exportWeeklyReportExcel } from "./exportWeeklyReportExcel";
import { defined } from "@shared/defined";
import { weekDaysFrom } from "../../../services/factory/bale-exports/weeklyReportWeeks";

export function registerFactoryWeeklyReportExportRoutes(app: Express) {
  // ───────────────────────────────────────────────
  // Weekly pivot production report (by category × day)
  // ───────────────────────────────────────────────
  app.get("/api/factory/weekly-report/export", requireAuth, async (req: Request, res: Response) => {
    try {
      const weeklyReportExcel = await exportWeeklyReportExcel(req, res);
      if (weeklyReportExcel.done) return weeklyReportExcel.value;
      const {
        format,
        mondayOfWeek,
        fmtDate,
        dayName,
        catBalMap,
        consumptionByDate,
        displayWeekKeys,
        periodLabel,
        weekMap,
        openingBalances,
        weekStockIn,
        allCatKeys,
        weekConsumption,
      } = weeklyReportExcel;

      // PDF format
      if (format === "pdf") {
        const doc = await createCompanyPdf(resolveActiveCompanyId(req), { margin: 30, landscape: true });
        streamPdf(res, doc, "weekly-production-report.pdf");

        const pageW = doc.page.width - 60;

        // Show "no data" page when the selected period has no weeks
        if (displayWeekKeys.length === 0) {
          addReportLogo(doc);
          doc
            .fontSize(13)
            .font("Helvetica-Bold")
            .text(`No production data found for period: ${periodLabel}`, 30, doc.y, { width: pageW, align: "center" });
          doc.end();
          return;
        }

        for (let wi = 0; wi < displayWeekKeys.length; wi++) {
          const wk = displayWeekKeys[wi];
          if (wi > 0) doc.addPage({ layout: "landscape" });
          const startY = weekTop(doc, wi === 0);

          const dates = defined(weekMap.get(wk), "week dates");
          const monDate = mondayOfWeek(dates[0]);
          const weekDaysMoSa = weekDaysFrom(monDate);

          const nDays = 7;
          const fixedW = 120 + 65 + 55 + 58 + 65;
          const dayW = Math.max(36, Math.floor((pageW - fixedW) / nDays));
          const titleText = `Week ${wk}  |  ${fmtDate(monDate)} – ${fmtDate(weekDaysMoSa[6])}`;
          doc.fontSize(11).font("Helvetica-Bold").text(titleText, 30, startY, { width: pageW, align: "center" });
          doc.moveDown(0.3);

          const amount = (header: string, width: number) => ({ header, width, align: "right" as const });
          const table = createPdfTable(doc, {
            columns: [
              { header: "CATEGORY", width: 120 },
              amount("Balance", 65),
              amount("Stock In", 55),
              ...weekDaysMoSa.map((d) => amount(`${dayName(d)}\n${fmtDate(d)}`, dayW)),
              amount("TOTAL", 58),
              amount("REMAINS", 65),
            ],
            fontSize: 7,
            header: { height: 14, line: PDF.ink },
          });
          const opening = defined(openingBalances.get(wk), "week opening balances");
          const sMap = defined(weekStockIn.get(wk), "week stock-in");
          const activeCats = allCatKeys
            .filter(
              (ck) => (defined(weekConsumption.get(wk), "week consumption").get(ck) || 0) > 0 || (sMap.get(ck) || 0) > 0
            )
            .sort((a, b) => (catBalMap.get(a)?.name || "").localeCompare(catBalMap.get(b)?.name || ""));

          let weekTotalBalance = 0,
            weekTotalStockIn = 0,
            weekTotalTotal = 0,
            weekTotalRemains = 0;
          const weekTotalByDay = Array(nDays).fill(0);
          const processActiveCats = () => {
            for (const ck of activeCats) {
              const info = defined(catBalMap.get(ck), "category balance");
              const openBal = opening.get(ck) || 0;
              const stockIn = sMap.get(ck) || 0;
              const dayVals = weekDaysMoSa.map((d) => consumptionByDate.get(d)?.get(ck) || 0);
              // Use authoritative weekConsumption (includes all 7 days) for TOTAL and REMAINS
              const total = defined(weekConsumption.get(wk), "week consumption").get(ck) || 0;
              const remains = openBal + stockIn - total;
              weekTotalBalance += openBal;
              weekTotalStockIn += stockIn;
              weekTotalTotal += total;
              weekTotalRemains += remains;
              dayVals.forEach((v, i) => {
                weekTotalByDay[i] += v;
              });

              table.row([
                info.name,
                Math.round(openBal).toLocaleString(),
                stockIn > 0.5 ? Math.round(stockIn).toLocaleString() : "-",
                ...dayVals.map((v) => (v > 0.5 ? Math.round(v).toLocaleString() : "-")),
                total > 0.5 ? Math.round(total).toLocaleString() : "-",
                Math.round(remains).toLocaleString(),
              ]);
            }
          };
          processActiveCats();
          const resolveWeekTotalStockRound = () =>
            weekTotalStockIn > 0.5 ? Math.round(weekTotalStockIn).toLocaleString() : "-";
          table.row(
            [
              "TOTAL",
              Math.round(weekTotalBalance).toLocaleString(),
              resolveWeekTotalStockRound(),
              ...weekTotalByDay.map((v) => (v > 0.5 ? Math.round(v).toLocaleString() : "-")),
              weekTotalTotal > 0.5 ? Math.round(weekTotalTotal).toLocaleString() : "-",
              Math.round(weekTotalRemains).toLocaleString(),
            ],
            { bold: true, gap: 3, line: PDF.ink }
          );
        }

        doc.end();
        return;
      }

      return res.status(400).json({ message: "Invalid format." });
    } catch (error: unknown) {
      logger.error("Error generating weekly report:", { error });
      sendHttpError(res, error);
    }
  });
}

function addReportLogo(doc: PDFKit.PDFDocument): number {
  drawCompanyHeading(doc, { y: 10 });
  return (doc.y = Math.max(doc.y, 130));
}

/** Where a week starts: at the top margin, or below the logo on the first page. */
function weekTop(doc: PDFKit.PDFDocument, firstPage: boolean): number {
  return firstPage ? addReportLogo(doc) : 30;
}
