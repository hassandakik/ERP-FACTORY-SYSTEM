/**
 * factoryBaleExportRoutes: FactoryWeeklyReportExport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { contentDisposition } from "../../../lib/contentDisposition";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { requireAuth } from "../../../auth";
import path from "path";
import fs from "fs";
import { exportWeeklyReportExcel } from "./exportWeeklyReportExcel";
import { defined } from "@shared/defined";
import { weekDaysFrom } from "./weeklyReportWeeks";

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
        const PDFDocument = (await import("pdfkit")).default;
        const doc = new PDFDocument({ margin: 30, size: "A4", layout: "landscape" });
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", contentDisposition("weekly-production-report.pdf"));
        doc.pipe(res);

        const pageW = doc.page.width - 60;
        const rowH = 14;
        const wpLogoPath = path.join(process.cwd(), "server", "hmd-logo.png");

        // Show "no data" page when the selected period has no weeks
        if (displayWeekKeys.length === 0) {
          addReportLogo(wpLogoPath, doc);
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
          // On the first page, place logo at top then continue below it.
          // On subsequent pages start from the top margin.
          let startY = 30; // default top margin
          const applyWiFsExistsSync = () => {
            if (wi === 0 && fs.existsSync(wpLogoPath)) {
              try {
                doc.image(wpLogoPath, (doc.page.width - 220) / 2, 10, { width: 220 });
                // Ensure we start below the logo — use whichever is lower: doc.y or a minimum clearance
                startY = Math.max(doc.y + 8, 130);
              } catch {
                startY = 30;
              }
            }
          };
          applyWiFsExistsSync();

          const dates = defined(weekMap.get(wk), "week dates");
          const monDate = mondayOfWeek(dates[0]);
          const weekDaysMoSa = weekDaysFrom(monDate);

          const nDays = 7;
          const fixedW = 120 + 65 + 55 + 58 + 65;
          const dayW = Math.max(36, Math.floor((pageW - fixedW) / nDays));
          const colWidths = [120, 65, 55, ...Array(nDays).fill(dayW), 58, 65];
          const colX: number[] = [30];
          const updateColX = () => {
            for (let i = 1; i < colWidths.length; i++) colX.push(colX[i - 1] + colWidths[i - 1]);
          };
          updateColX();

          const titleText = `Week ${wk}  |  ${fmtDate(monDate)} – ${fmtDate(weekDaysMoSa[6])}`;
          doc.fontSize(11).font("Helvetica-Bold").text(titleText, 30, startY, { width: pageW, align: "center" });
          doc.moveDown(0.3);

          const headers = [
            "CATEGORY",
            "Balance",
            "Stock In",
            ...weekDaysMoSa.map((d) => `${dayName(d)}\n${fmtDate(d)}`),
            "TOTAL",
            "REMAINS",
          ];
          const hy = doc.y;
          doc.fontSize(7).font("Helvetica-Bold");
          headers.forEach((h, i) => {
            const lines = h.split("\n");
            lines.forEach((line, li) => {
              doc.text(line, colX[i], hy + li * 8, {
                width: colWidths[i] - 2,
                align: i === 0 ? "left" : "right",
                lineBreak: false,
              });
            });
          });
          const resolveHeadersIncludes = () => (headers.some((h) => h.includes("\n")) ? 8 : 0);
          const hh = rowH + resolveHeadersIncludes();
          const lineY = hy + hh;
          doc
            .moveTo(30, lineY)
            .lineTo(30 + colWidths.reduce((a, b) => a + b, 0), lineY)
            .stroke();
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
          let rowY = lineY + 3;
          doc.font("Helvetica").fontSize(7);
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

              const rowVals = [
                info.name,
                Math.round(openBal).toLocaleString(),
                stockIn > 0.5 ? Math.round(stockIn).toLocaleString() : "-",
                ...dayVals.map((v) => (v > 0.5 ? Math.round(v).toLocaleString() : "-")),
                total > 0.5 ? Math.round(total).toLocaleString() : "-",
                Math.round(remains).toLocaleString(),
              ];
              rowVals.forEach((v, i) => {
                doc.text(String(v), colX[i], rowY, {
                  width: colWidths[i] - 2,
                  align: i === 0 ? "left" : "right",
                  lineBreak: false,
                });
              });
              rowY += rowH;
            }
          };
          processActiveCats();
          doc
            .moveTo(30, rowY)
            .lineTo(30 + colWidths.reduce((a, b) => a + b, 0), rowY)
            .strokeColor("#000000")
            .stroke();
          rowY += 3;
          doc.font("Helvetica-Bold").fontSize(7);
          const resolveWeekTotalStockRound = () =>
            weekTotalStockIn > 0.5 ? Math.round(weekTotalStockIn).toLocaleString() : "-";
          const totVals = [
            "TOTAL",
            Math.round(weekTotalBalance).toLocaleString(),
            resolveWeekTotalStockRound(),
            ...weekTotalByDay.map((v) => (v > 0.5 ? Math.round(v).toLocaleString() : "-")),
            weekTotalTotal > 0.5 ? Math.round(weekTotalTotal).toLocaleString() : "-",
            Math.round(weekTotalRemains).toLocaleString(),
          ];
          totVals.forEach((v, i) => {
            doc.text(String(v), colX[i], rowY, {
              width: colWidths[i] - 2,
              align: i === 0 ? "left" : "right",
              lineBreak: false,
            });
          });
        }

        doc.end();
        return;
      }

      return res.status(400).json({ message: "Invalid format." });
    } catch (error: unknown) {
      logger.error("Error generating weekly report:", { error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

function addReportLogo(wpLogoPath: string, doc: PDFKit.PDFDocument) {
  const hasLogo = fs.existsSync(wpLogoPath);
  if (hasLogo) {
    try {
      doc.image(wpLogoPath, (doc.page.width - 220) / 2, 10, { width: 220 });
    } catch {
      // Failure here is non-fatal and the surrounding flow continues deliberately.
    }
    if (doc.y < 130) doc.y = 130;
    doc.moveDown(0.5);
  }
}
