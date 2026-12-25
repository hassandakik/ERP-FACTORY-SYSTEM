import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
// Extracted from ./locationInventoryRoutes.ts to keep that module under the source-size cap.
import { styleFactoryOperationalWorkbook } from "@shared/universal-excel/factoryOperationalStyle";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { requireAuth } from "../../../auth";
import type Decimal from "decimal.js";
import { MoneyDecimal } from "../../../lib/money";
import { amount, cents } from "./locationInventoryRoutesAmount";
import { loadLocationInventoryExcelData } from "./loadLocationInventoryExcelData";
import { buildLocationInventoryExcelWorkbook } from "./buildLocationInventoryExcelWorkbook";
import { appendIndependentInventoryExport } from "./appendIndependentInventoryExport";

export function registerLocationInventoryExcelExportRoute(app: Express) {
  app.get(
    "/api/factory/location-inventory/:locationId/export/excel",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const locationInventoryExcelData = await loadLocationInventoryExcelData(req, res);
        if (locationInventoryExcelData.done) return locationInventoryExcelData.value;
        const { companyId, locationId, includeCost, includeSellPrice, bales, products, productCategoryNameMap } =
          locationInventoryExcelData;
        const productProductionPriceMap = new Map(products.map((p) => [p.id, amount(p.productionPrice).toNumber()]));
        const productSellingPriceMap = new Map(products.map((p) => [p.id, amount(p.sellingPrice).toNumber()]));

        const isWiperOrGarbage = (catName: string) => {
          const n = catName.toLowerCase();
          return n.includes("wiper") || n.includes("garbage") || n.includes("rag");
        };

        const locationInventoryExcelWorkbook = await buildLocationInventoryExcelWorkbook(
          { bales, productCategoryNameMap, includeCost, includeSellPrice },
          isWiperOrGarbage,
          productProductionPriceMap,
          productSellingPriceMap,
          req.query.view === "book"
        );
        const { sortedBales, workbook, HEADER_TEAL, ROW_ALT, TOTAL_BG, NUM_FMT, styleHeaderRow, applyDataRow } =
          locationInventoryExcelWorkbook;

        // Sheet 3: Bale Details (main only — no wipers/garbage)
        const mainBales = sortedBales.filter((b) => {
          const pid = b.productId ?? 0;
          const cat = productCategoryNameMap.get(pid) || b.category || "";
          return !isWiperOrGarbage(cat);
        });

        const baleSheet = workbook.addWorksheet("Bale Details");
        const baleCols: Array<{ header: string; key: string; width: number }> = [
          { header: "Bale Ref #", key: "referenceNumber", width: 24 },
          ...(req.query.view === "book" ? [{ header: "Status", key: "status", width: 14 }] : []),
          { header: "Article Code", key: "articleCode", width: 18 },
          { header: "Product Name", key: "productName", width: 38 },
          { header: "Category", key: "category", width: 22 },
          { header: "Grade", key: "grade", width: 12 },
          { header: "Weight (kg)", key: "weightKg", width: 14 },
        ];
        if (includeCost) {
          baleCols.push({ header: "Cost/kg", key: "costPerKg", width: 14 });
          baleCols.push({ header: "Total Cost", key: "totalCost", width: 14 });
        }
        baleSheet.columns = baleCols;
        styleHeaderRow(baleSheet.getRow(1), HEADER_TEAL);

        mainBales.forEach((b, idx) => {
          const pid = b.productId ?? 0;
          const rd: Record<string, string | number> = {
            referenceNumber: b.referenceNumber,
            status: b.status,
            articleCode: b.articleCode || "",
            productName: b.productName || "",
            category: productCategoryNameMap.get(pid) || b.category || "",
            grade: b.grade || "",
            weightKg: amount(b.weightKg).toNumber(),
          };
          if (includeCost) {
            rd.costPerKg = amount(b.costPerKg).toNumber();
            rd.totalCost = amount(b.totalCost).toNumber();
          }
          const exRow = baleSheet.addRow(rd);
          applyDataRow(exRow, idx % 2 === 1, ROW_ALT);
          exRow.getCell("weightKg").numFmt = NUM_FMT;
          if (includeCost) {
            exRow.getCell("costPerKg").numFmt = usdRateFmt;
            exRow.getCell("totalCost").numFmt = usdMoneyFmt;
          }
        });

        baleSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: baleCols.length } };
        baleSheet.views = [{ state: "frozen", ySplit: 1 }];

        // Sheet 4: Garbage & Wiper Bale Details (with reference numbers)
        const HEADER_ORANGE = "FF7B3F00";
        const ROW_WG_DETAIL_ALT = "FFFFF8F0";

        const garbageBales = sortedBales.filter((b) => {
          const pid = b.productId ?? 0;
          const cat = productCategoryNameMap.get(pid) || b.category || "";
          return isWiperOrGarbage(cat);
        });

        const garbageDetailSheet = workbook.addWorksheet("Garbage & Wiper Details");
        const garbageBaleCols: Array<{ header: string; key: string; width: number }> = [
          { header: "Bale Ref #", key: "referenceNumber", width: 24 },
          ...(req.query.view === "book" ? [{ header: "Status", key: "status", width: 14 }] : []),
          { header: "Bale Code", key: "baleCode", width: 18 },
          { header: "Article Code", key: "articleCode", width: 18 },
          { header: "Product Name", key: "productName", width: 38 },
          { header: "Category", key: "category", width: 22 },
          { header: "Grade", key: "grade", width: 12 },
          { header: "Weight (kg)", key: "weightKg", width: 14 },
        ];
        if (includeCost) {
          garbageBaleCols.push({ header: "Cost/kg", key: "costPerKg", width: 14 });
          garbageBaleCols.push({ header: "Total Cost", key: "totalCost", width: 14 });
        }
        garbageDetailSheet.columns = garbageBaleCols;
        styleHeaderRow(garbageDetailSheet.getRow(1), HEADER_ORANGE);

        let gbTotalKg: Decimal = new MoneyDecimal(0);
        garbageBales.forEach((b, idx) => {
          const pid = b.productId ?? 0;
          const w = amount(b.weightKg).toNumber();
          gbTotalKg = gbTotalKg.plus(w);
          const rd: Record<string, string | number> = {
            referenceNumber: b.referenceNumber,
            status: b.status,
            baleCode: b.baleCode || "",
            articleCode: b.articleCode || "",
            productName: b.productName || "",
            category: productCategoryNameMap.get(pid) || b.category || "",
            grade: b.grade || "",
            weightKg: w,
          };
          if (includeCost) {
            rd.costPerKg = amount(b.costPerKg).toNumber();
            rd.totalCost = amount(b.totalCost).toNumber();
          }
          const exRow = garbageDetailSheet.addRow(rd);
          applyDataRow(exRow, idx % 2 === 1, ROW_WG_DETAIL_ALT);
          exRow.getCell("weightKg").numFmt = NUM_FMT;
          if (includeCost) {
            exRow.getCell("costPerKg").numFmt = usdRateFmt;
            exRow.getCell("totalCost").numFmt = usdMoneyFmt;
          }
        });

        // Totals row for garbage sheet
        if (garbageBales.length > 0) {
          garbageDetailSheet.addRow({});
          const gtd: Record<string, string | number> = {
            referenceNumber: "",
            baleCode: "",
            articleCode: "",
            productName: `TOTAL — ${garbageBales.length} bales`,
            category: "",
            grade: "",
            weightKg: cents(gbTotalKg),
          };
          if (includeCost) {
            gtd.costPerKg = "";
            gtd.totalCost = cents(
              garbageBales.reduce((sum: Decimal, b) => sum.plus(amount(b.totalCost)), new MoneyDecimal(0))
            );
          }
          const gtr = garbageDetailSheet.addRow(gtd);
          gtr.font = { bold: true };
          gtr.eachCell({ includeEmpty: false }, (cell) => {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG } };
          });
          gtr.getCell("weightKg").numFmt = NUM_FMT;
          if (includeCost) gtr.getCell("totalCost").numFmt = usdMoneyFmt;
        }

        garbageDetailSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: garbageBaleCols.length } };
        garbageDetailSheet.views = [{ state: "frozen", ySplit: 1 }];

        const dateStr = getClientDate(req);
        // Build buffer BEFORE setting headers so ExcelJS errors can still return a clean JSON 500.
        const independentSheets =
          req.query.view === "book"
            ? []
            : await appendIndependentInventoryExport(workbook, req, companyId, locationId, includeSellPrice);
        styleFactoryOperationalWorkbook(workbook, [
          ...independentSheets,
          { name: "Stock Summary", headerRow: 1 },
          { name: "Wipers & Garbage", headerRow: 1 },
          { name: "Bale Details", headerRow: 1 },
          { name: "Garbage & Wiper Details", headerRow: 1 },
        ]);
        const xlsBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="inventory_location_${locationId}_${dateStr}.xlsx"`);
        res.setHeader("Content-Length", xlsBuffer.byteLength);
        res.end(xlsBuffer);
      } catch (error: unknown) {
        logger.error("Error exporting inventory Excel:", { error: error });
        if (!res.headersSent) res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}

const usdRateFmt = excelNumberFormat("unit-price", { currencyCode: "USD", maximumFractionDigits: 8 });
const usdMoneyFmt = excelNumberFormat("money", { currencyCode: "USD" });
