/**
 * containerLoadedItemsRoutes: ContainerLoadedItemSummary endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { contentDisposition } from "../../lib/contentDisposition";
import type { Express, Request, Response, RequestHandler } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import ExcelJS from "exceljs";

import { loadVerificationSummaryExportData } from "./loadVerificationSummaryExportData";

export function registerContainerLoadedItemSummaryRoutes(app: Express, requireAuth: RequestHandler) {
  app.get(
    "/api/suppliers/:supplierId/containers/:containerId/verification-summary-export.xlsx",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const verificationSummaryExportDataResult = await loadVerificationSummaryExportData(req, res);
        if (verificationSummaryExportDataResult.done) return verificationSummaryExportDataResult.value;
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
        } = verificationSummaryExportDataResult;

        const wb = new ExcelJS.Workbook();
        wb.creator = "ERP POS System";
        wb.created = new Date();
        const sheet = wb.addWorksheet("Comparison");

        const sc = {
          headerBg: "1F4E79",
          headerFont: "FFFFFF",
          overloadedBg: "FCE4EC",
          shortBg: "FFF3E0",
          notRequestedBg: "FFF9C4",
          overloadedBorder: "C62828",
          shortBorder: "E65100",
          notRequestedBorder: "F57F17",
          priceDiffBorder: "1565C0",
          titleBg: "263238",
          titleFont: "FFFFFF",
          summaryBg: "F5F5F5",
        };
        const sThin: Partial<import("exceljs").Borders> = {
          top: { style: "thin", color: { argb: "BDBDBD" } },
          left: { style: "thin", color: { argb: "BDBDBD" } },
          bottom: { style: "thin", color: { argb: "BDBDBD" } },
          right: { style: "thin", color: { argb: "BDBDBD" } },
        };
        const dblBorder: Partial<import("exceljs").Borders> = {
          top: { style: "double", color: { argb: "424242" } },
          bottom: { style: "double", color: { argb: "424242" } },
          left: sThin.left,
          right: sThin.right,
        };

        const addBlock = (
          title: string,
          sectionColor: string,
          { columns, data, statusColorFn, includeAutoFilter = false }: SummaryBlock
        ) => {
          const numCols = columns.length;

          const titleRow = sheet.addRow([title]);
          titleRow.height = 30;
          titleRow.getCell(1).font = { bold: true, size: 14, color: { argb: sc.titleFont } };
          titleRow.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: sc.titleBg } };
          titleRow.getCell(1).alignment = { vertical: "middle", horizontal: "left" };
          if (numCols > 1) sheet.mergeCells(sheet.rowCount, 1, sheet.rowCount, numCols);

          const infoData: [string, string][] = [
            ["Supplier", supplier?.legalName || `ID ${supplierId}`],
            ["Container", container?.containerNumber || `ID ${containerId}`],
            ["Proforma", proforma.reference],
            ["Date", new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })],
            ["Total Items", String(data.length)],
          ];
          for (const [label, value] of infoData) {
            const r = sheet.addRow([label, value]);
            r.getCell(1).font = { bold: true, size: 10, color: { argb: "616161" } };
            r.getCell(2).font = { size: 10 };
          }
          sheet.addRow([]);

          const headerRowNum = sheet.rowCount + 1;
          const headerRow = sheet.addRow(columns.map((c) => c.header));
          headerRow.height = 24;
          headerRow.eachCell((cell: ExcelJS.Cell) => {
            cell.font = { bold: true, size: 10, color: { argb: sc.headerFont } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: sectionColor } };
            cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
            cell.border = sThin;
          });

          columns.forEach((col, i) => {
            const c = sheet.getColumn(i + 1);
            if (!c.width || (c.width as number) < col.width) c.width = col.width;
            if (col.numFmt) c.numFmt = col.numFmt;
          });

          if (data.length === 0) {
            const emptyRow = sheet.addRow(["No items"]);
            if (numCols > 1) sheet.mergeCells(sheet.rowCount, 1, sheet.rowCount, numCols);
            emptyRow.getCell(1).alignment = { horizontal: "center" };
            emptyRow.getCell(1).font = { italic: true, color: { argb: "9E9E9E" } };
          } else {
            for (let i = 0; i < data.length; i++) {
              const item = data[i];
              const values = columns.map((c) => item[c.key]);
              const dataRow = sheet.addRow(values);
              const resolveScSummaryBg = () => (i % 2 !== 0 ? sc.summaryBg : null);
              const rowBg = statusColorFn ? statusColorFn(item) : resolveScSummaryBg();
              dataRow.eachCell((cell: ExcelJS.Cell) => {
                cell.border = sThin;
                cell.alignment = { vertical: "middle" };
                if (rowBg) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: rowBg } };
              });
            }
            sheet.addRow([]);
            const totalValues = columns.map((c, i) => {
              if (i === 0) return "TOTAL";
              const sum = data.reduce((s: number, item) => {
                const value = item[c.key];
                return s + (typeof value === "number" ? value : 0);
              }, 0);
              return typeof data[0]?.[c.key] === "number" ? sum : "";
            });
            const totalRow = sheet.addRow(totalValues);
            totalRow.font = { bold: true, size: 10 };
            totalRow.eachCell((cell: ExcelJS.Cell, colN: number) => {
              cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: sc.summaryBg } };
              cell.border = dblBorder;
              const col = columns[colN - 1];
              if (col?.numFmt) cell.numFmt = col.numFmt;
            });
          }

          if (includeAutoFilter) {
            sheet.autoFilter = { from: { row: headerRowNum, column: 1 }, to: { row: headerRowNum, column: numCols } };
          }
          sheet.addRow([]);
        };

        addBlock("Container Verification - Full Comparison", sc.headerBg, {
          columns: [
            { header: "Barcode", key: "barcode", width: 18 },
            { header: "Item Name", key: "itemName", width: 28 },
            { header: "Expected Qty", key: "expectedQty", width: 14, numFmt: "#,##0" },
            { header: "Loaded Qty", key: "loadedQty", width: 14, numFmt: "#,##0" },
            { header: "Qty Diff", key: "qtyDiff", width: 12, numFmt: "+#,##0;-#,##0;0" },
            { header: "Proforma Price", key: "expPrice", width: 14, numFmt: "#,##0.00" },
            { header: "Loaded Price", key: "loadPrice", width: 14, numFmt: "#,##0.00" },
            { header: "Price Diff", key: "priceDiff", width: 12, numFmt: "+#,##0.00;-#,##0.00;0" },
            { header: "Status", key: "status", width: 16 },
          ],
          data: fullComparison,
          statusColorFn: (item) => {
            if (item.status === "OVERLOADED") return sc.overloadedBg;
            if (item.status === "SHORT" || item.status === "MISSING") return sc.shortBg;
            if (item.status === "NOT REQUESTED") return sc.notRequestedBg;
            return null;
          },
          includeAutoFilter: true,
        });

        addBlock("Less Loaded", sc.shortBorder, {
          columns: [
            { header: "Item Name", key: "itemName", width: 28 },
            { header: "Qty", key: "qty", width: 14, numFmt: "#,##0" },
          ],
          data: lessLoaded,
        });

        addBlock("Over Loaded", sc.overloadedBorder, {
          columns: [
            { header: "Item Name", key: "itemName", width: 28 },
            { header: "Qty", key: "qty", width: 14, numFmt: "#,##0" },
          ],
          data: overloaded,
        });

        addBlock("Loaded Not Requested", sc.notRequestedBorder, {
          columns: [
            { header: "Item Name", key: "itemName", width: 28 },
            { header: "Qty", key: "qty", width: 14, numFmt: "#,##0" },
          ],
          data: notRequested,
        });

        const hasKgDiff = priceDiffs.some((r) => r.kgDiff != null);
        const priceDiffCols: ColDef[] = hasKgDiff
          ? [
              { header: "Item Name", key: "itemName", width: 28 },
              { header: "KG Diff", key: "kgDiff", width: 14, numFmt: "#,##0.00" },
              { header: "Item Price Diff", key: "itemPriceDiff", width: 16, numFmt: "#,##0.00" },
            ]
          : [
              { header: "Item Name", key: "itemName", width: 28 },
              { header: "Item Price Diff", key: "itemPriceDiff", width: 16, numFmt: "#,##0.00" },
            ];
        addBlock("Price Diff", sc.priceDiffBorder, { columns: priceDiffCols, data: priceDiffs });

        const safeSupplierS = (supplier?.legalName || "").replace(/[^a-zA-Z0-9 ]/g, "").trim();
        const safeContainerS = (container?.containerNumber || String(containerId)).replace(/[^a-zA-Z0-9]/g, "");
        const summaryFileName = `Verification Summary ${safeSupplierS} ${safeContainerS}.xlsx`;
        const xlsBuffer2 = Buffer.from(await wb.xlsx.writeBuffer());
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", contentDisposition(summaryFileName));
        res.setHeader("Content-Length", xlsBuffer2.byteLength);
        res.end(xlsBuffer2);
      } catch (error: unknown) {
        logger.error("Summary export error:", { error: error });
        if (!res.headersSent) sendHttpError(res, error);
      }
    }
  );
}

type SummaryBlock = {
  columns: ColDef[];
  data: SheetRow[];
  statusColorFn?: (row: SheetRow) => string | null;
  includeAutoFilter?: boolean;
};

type ColDef = { header: string; key: string; width: number; numFmt?: string };

type SheetRow = Record<string, string | number | boolean | null | undefined>;
