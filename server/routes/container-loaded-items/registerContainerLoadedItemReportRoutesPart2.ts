// Extracted from ./reports.ts to keep that module under the source-size cap.
import type { Express, Request, RequestHandler, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { handleGetSuppliersSupplierIdContainersContainerIdVerificaStep1 } from "./handleGetSuppliersSupplierIdContainersContainerIdVerificaStep1";
import { handleGetSuppliersSupplierIdContainersContainerIdVerificaStep2 } from "./handleGetSuppliersSupplierIdContainersContainerIdVerificaStep2";

export function registerContainerLoadedItemReportRoutesPart2(app: Express, requireAuth: RequestHandler) {
  app.get(
    "/api/suppliers/:supplierId/containers/:containerId/verification-export.xlsx",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const step1Result = await handleGetSuppliersSupplierIdContainersContainerIdVerificaStep1(req, res);
        if (step1Result.done) return step1Result.value;
        const {
          supplierId,
          containerId,
          proforma,
          container,
          supplier,
          overloaded,
          lessLoaded,
          notRequested,
          priceDiffs,
          fullComparison,
        } = step1Result;

        const step2Result = handleGetSuppliersSupplierIdContainersContainerIdVerificaStep2({
          supplier,
          supplierId,
          container,
          containerId,
          proforma,
          fullComparison,
        });
        const { workbook, colors, thinBorder, addStyledSheet } = step2Result;

        addStyledSheet(
          "Overloaded",
          `Overloaded Items (${overloaded.length})`,
          colors.overloadedBorder,
          [
            { header: "Barcode", key: "barcode", width: 18 },
            { header: "Item Name", key: "itemName", width: 28 },
            { header: "Expected Qty", key: "expectedQty", width: 14, numFmt: "#,##0" },
            { header: "Loaded Qty", key: "qty", width: 14, numFmt: "#,##0" },
            { header: "Excess", key: "excess", width: 12, numFmt: "#,##0" },
            { header: "Total Weight", key: "totalWeight", width: 14, numFmt: "#,##0.000" },
            { header: "Total Value", key: "totalValue", width: 14, numFmt: "#,##0.00" },
          ],
          overloaded
        );

        addStyledSheet(
          "Less Loaded",
          `Less Loaded / Missing (${lessLoaded.length})`,
          colors.shortBorder,
          [
            { header: "Barcode", key: "barcode", width: 18 },
            { header: "Item Name", key: "itemName", width: 28 },
            { header: "Expected Qty", key: "expectedQty", width: 14, numFmt: "#,##0" },
            { header: "Loaded Qty", key: "qty", width: 14, numFmt: "#,##0" },
            { header: "Short", key: "short", width: 12, numFmt: "#,##0" },
            { header: "Total Weight", key: "totalWeight", width: 14, numFmt: "#,##0.000" },
            { header: "Total Value", key: "totalValue", width: 14, numFmt: "#,##0.00" },
          ],
          lessLoaded
        );

        addStyledSheet(
          "Not Requested",
          `Loaded But Not Requested (${notRequested.length})`,
          colors.notRequestedBorder,
          [
            { header: "Barcode", key: "barcode", width: 18 },
            { header: "Item Name", key: "itemName", width: 28 },
            { header: "Qty", key: "qty", width: 14, numFmt: "#,##0" },
            { header: "Total Weight", key: "totalWeight", width: 14, numFmt: "#,##0.000" },
            { header: "Total Value", key: "totalValue", width: 14, numFmt: "#,##0.00" },
          ],
          notRequested
        );

        addStyledSheet(
          "Price Differences",
          `Price Differences (${priceDiffs.length})`,
          colors.priceDiffBorder,
          [
            { header: "Barcode", key: "barcode", width: 18 },
            { header: "Item Name", key: "itemName", width: 28 },
            { header: "Proforma Price", key: "proformaPrice", width: 14, numFmt: "#,##0.00" },
            { header: "Loaded Price", key: "loadedPrice", width: 14, numFmt: "#,##0.00" },
            { header: "Diff/Bale", key: "diff", width: 12, numFmt: "+#,##0.00;-#,##0.00;0" },
            { header: "Qty", key: "qty", width: 10, numFmt: "#,##0" },
            { header: "Total Diff", key: "totalDiff", width: 14, numFmt: "+#,##0.00;-#,##0.00;0" },
          ],
          priceDiffs
        );

        const summarySheet = workbook.addWorksheet("Summary");
        const sumTitleRow = summarySheet.addRow(["Verification Summary"]);
        sumTitleRow.font = { bold: true, size: 16, color: { argb: colors.titleFont } };
        sumTitleRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: colors.titleBg } };
        sumTitleRow.height = 36;
        sumTitleRow.alignment = { vertical: "middle", horizontal: "center" };
        summarySheet.mergeCells(1, 1, 1, 3);

        summarySheet.addRow([]);
        const infoRows = [
          ["Supplier", supplier?.legalName || ""],
          ["Container", container?.containerNumber || ""],
          ["Proforma", proforma.reference],
          ["Date", new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })],
        ];
        for (const [label, value] of infoRows) {
          const r = summarySheet.addRow([label, value]);
          r.getCell(1).font = { bold: true, size: 11 };
          r.getCell(2).font = { size: 11 };
        }
        summarySheet.addRow([]);

        const summaryData = [
          ["Category", "Count", "Color"],
          ["Total Items Compared", fullComparison.length, colors.headerBg],
          ["Overloaded", overloaded.length, colors.overloadedBorder],
          ["Less Loaded / Missing", lessLoaded.length, colors.shortBorder],
          ["Not Requested", notRequested.length, colors.notRequestedBorder],
          ["Price Differences", priceDiffs.length, colors.priceDiffBorder],
          ["OK (Matched)", fullComparison.filter((c) => c.status === "OK").length, "2E7D32"],
        ];

        const sumHeaderRow = summarySheet.addRow([summaryData[0][0], summaryData[0][1]]);
        sumHeaderRow.eachCell((cell) => {
          cell.font = { bold: true, size: 11, color: { argb: colors.headerFont } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: colors.headerBg } };
          cell.border = thinBorder;
          cell.alignment = { horizontal: "center" };
        });

        for (let i = 1; i < summaryData.length; i++) {
          const [label, count, color] = summaryData[i];
          const r = summarySheet.addRow([label, count]);
          r.getCell(1).font = { bold: true, size: 11 };
          r.getCell(1).border = thinBorder;
          r.getCell(2).font = { bold: true, size: 14, color: { argb: color as string } };
          r.getCell(2).alignment = { horizontal: "center" };
          r.getCell(2).border = thinBorder;
          r.height = 22;
        }

        summarySheet.getColumn(1).width = 28;
        summarySheet.getColumn(2).width = 18;

        workbook.worksheets.forEach((ws, idx: number) => {
          if (idx > 0) return;
        });

        const safeSupplier = (supplier?.legalName || "").replace(/[^a-zA-Z0-9 ]/g, "").trim();
        const safeContainer = (container?.containerNumber || String(containerId)).replace(/[^a-zA-Z0-9]/g, "");
        const fileName = `Verification ${safeSupplier} ${safeContainer}.xlsx`;
        const xlsBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
        res.setHeader("Content-Length", xlsBuffer.byteLength);
        res.end(xlsBuffer);
      } catch (error: unknown) {
        logger.error("Export error:", { error: error });
        if (!res.headersSent) res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
