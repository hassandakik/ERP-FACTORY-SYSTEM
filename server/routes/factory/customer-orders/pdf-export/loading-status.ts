/**
 * orderPdfExportRoutes: OrderLoadingStatusExport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { contentDisposition } from "../../../../lib/contentDisposition";
import { requireAuth } from "../../../../auth";

import { buildExportFilename } from "../orderHelpers";
import { handleGetFactoryCustomerOrdersIdLoadingStatusExportStep1 } from "./handleGetFactoryCustomerOrdersIdLoadingStatusExportStep1";
import { handleGetFactoryCustomerOrdersIdLoadingStatusExportStep2 } from "./handleGetFactoryCustomerOrdersIdLoadingStatusExportStep2";
import { handleGetFactoryCustomerOrdersIdLoadingStatusExportStep3 } from "./handleGetFactoryCustomerOrdersIdLoadingStatusExportStep3";

export function registerOrderLoadingStatusExportRoutes(app: Express) {
  app.get(
    "/api/factory/customer-orders/:id/loading-status-export",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const step1Result = await handleGetFactoryCustomerOrdersIdLoadingStatusExportStep1(req, res);
        if (step1Result.done) return step1Result.value;
        const { orderId, order, proformaMap, baleLinks, loadedMap, productNameMap } = step1Result;

        const step2Result = handleGetFactoryCustomerOrdersIdLoadingStatusExportStep2({
          proformaMap,
          loadedMap,
          productNameMap,
          order,
        });
        const { rows } = step2Result;

        const step3Result = await handleGetFactoryCustomerOrdersIdLoadingStatusExportStep3({ order, orderId, rows });
        const { workbook, DARK_BLUE, WHITE, LIGHT_GRAY, setFill } = step3Result;

        // ── Second sheet: individual Bale References ──
        const refSheet = workbook.addWorksheet("Bale References");
        refSheet.columns = [
          { key: "num", width: 6 }, // #
          { key: "ref", width: 22 }, // Reference Number
          { key: "code", width: 16 }, // Article Code
          { key: "prod", width: 32 }, // Product Name
        ];

        const refHdr = refSheet.addRow(["#", "Reference Number", "Article Code", "Product"]);
        refHdr.height = 24;
        refHdr.eachCell((cell) => {
          cell.font = { bold: true, color: { argb: WHITE }, size: 11 };
          setFill(cell, DARK_BLUE);
          cell.alignment = { horizontal: "center", vertical: "middle" };
          cell.border = {
            top: { style: "thin", color: { argb: WHITE } },
            bottom: { style: "thin", color: { argb: WHITE } },
            left: { style: "thin", color: { argb: WHITE } },
            right: { style: "thin", color: { argb: WHITE } },
          };
        });

        // Build per-bale rows sorted by article code then reference number
        const baleRefRows = baleLinks
          .map((link) => {
            const code = link.productArticleCode || link.baleArticleCode || link.orderBaleArticleCode || "";
            const refNum = link.baleReferenceNumber || link.baleCode || `BALE-${link.baleId}`;
            const prodName =
              productNameMap.get(code) || link.productName || link.baleProductName || link.baleName || code;
            return { code, refNum, prodName };
          })
          .filter((r) => r.refNum)
          .sort((a, b) => a.code.localeCompare(b.code) || a.refNum.localeCompare(b.refNum));

        baleRefRows.forEach((r, idx) => {
          const dr = refSheet.addRow([idx + 1, r.refNum, r.code, r.prodName]);
          dr.height = 20;
          dr.eachCell((cell) => {
            cell.font = { size: 11 };
          });
          if (idx % 2 === 1) dr.eachCell((cell) => setFill(cell, LIGHT_GRAY));
          dr.getCell(1).alignment = { horizontal: "center" };
          dr.eachCell((cell) => {
            cell.border = {
              top: { style: "thin", color: { argb: "FFDDDDDD" } },
              bottom: { style: "thin", color: { argb: "FFDDDDDD" } },
              left: { style: "thin", color: { argb: "FFDDDDDD" } },
              right: { style: "thin", color: { argb: "FFDDDDDD" } },
            };
          });
        });

        const xlsBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader(
          "Content-Disposition",
          contentDisposition(
            buildExportFilename([order.containerNumber, order.customerName, order.destination], "xlsx")
          )
        );
        res.setHeader("Content-Length", xlsBuffer.byteLength);
        res.end(xlsBuffer);
      } catch (error: unknown) {
        logger.error("Error exporting loading status:", { error: error });
        if (!res.headersSent) res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // ─────── INVOICE CONTAINER TRACKING ─────────────────────────────────────
  // GET /api/factory/invoice-container-tracking
  // Returns all VERIFIED / FINALIZED factory invoices that have a container
  // number, enriched with ETA + tracking status from the ERP containers table
  // (the Maersk / CMA auto-tracking system).
}
