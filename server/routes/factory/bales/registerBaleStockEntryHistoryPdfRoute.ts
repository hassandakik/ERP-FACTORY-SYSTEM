import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { contentDisposition } from "../../../lib/contentDisposition";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import {
  layoutHistoryTable,
  pageLayout,
  buildSearchFilter,
  buildStatusFilter,
  resolveDateRange,
  readRole,
} from "./baleHistoryPdfLayout";
// Extracted from ./registerBaleBarcodeLookupRoute.ts

import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { resultRows } from "../../../lib/queryResult";
import { sql } from "drizzle-orm";

export function registerBaleStockEntryHistoryPdfRoute(app: Express) {
  // ── Stock Entry History: PDF Export ──────────────────────────────────────
  app.get("/api/factory/bales/stock-entry-history/export-pdf", requireAuth, async (req: Request, res: Response) => {
    try {
      const resolveCompanyId = () => resolveActiveCompanyId(req);
      const companyId = resolveCompanyId();
      if (!companyId) return sendNoCompanySelected(res);
      const isPrivileged = readRole(req);

      const { startDate, endDate, workerId, productId, locationId, status, search, includeUnassigned } =
        req.query as Record<string, string>;

      const today = getClientDate(req);
      const { effectiveStart, effectiveEnd, workerFilter, productFilter } = resolveDateRange(
        startDate,
        today,
        endDate,
        workerId,
        productId
      );
      const locationFilter = locationId ? sql`AND fb.erp_location_id = ${parseInt(locationId)}` : sql``;
      const { statusFilter, searchFilter, unassignedFilter, deletedFilter } = buildStatusFilter(
        status,
        search,
        includeUnassigned,
        isPrivileged
      );
      // Explicit date ranges always constrain reference searches; legacy search
      // without date parameters may still find historical references globally.
      const dateFilter = buildSearchFilter(search, startDate, endDate, effectiveStart, effectiveEnd);

      const rows = await db.execute(sql`
        SELECT
          fb.stock_entry_date::text AS "stockEntryDate",
          fb.erp_location_id AS "erpLocationId",
          COALESCE(l.name, 'Unknown') AS "locationName",
          fb.finalized_by AS "workerId",
          fw.full_name AS "workerName",
          fb.product_id AS "productId",
          fbp.name AS "productName",
          fbp.article_code AS "articleCode",
          COUNT(*)::int AS "baleCount",
          ROUND(SUM(CAST(fb.weight_kg AS numeric)), 3) AS "totalWeight",
          ROUND(AVG(CAST(fb.weight_kg AS numeric)), 3) AS "avgWeight",
          MIN(fb.finalized_at) AS "firstFinalizedAt",
          MAX(fb.finalized_at) AS "lastFinalizedAt",
          JSON_AGG(JSON_BUILD_OBJECT(
            'id', fb.id,
            'referenceNumber', fb.reference_number,
            'weightKg', fb.weight_kg,
            'status', fb.status,
            'finalizedAt', fb.finalized_at,
            'stockEntryDate', fb.stock_entry_date::text,
            'locationName', COALESCE(l.name, 'Unknown'),
            'workerName', fw.full_name,
            'productName', fbp.name,
            'articleCode', fbp.article_code
          ) ORDER BY fb.finalized_at ASC) AS "bales"
        FROM factory_bales fb
        LEFT JOIN factory_workers fw ON fb.finalized_by = fw.id AND fw.company_id = ${companyId}
        LEFT JOIN factory_bale_products fbp ON fb.product_id = fbp.id AND fbp.company_id = ${companyId}
        LEFT JOIN locations l ON fb.erp_location_id = l.id AND l.company_id = ${companyId}
        WHERE fb.company_id = ${companyId}
          ${deletedFilter}
          AND fb.stock_entry_date IS NOT NULL
          ${dateFilter}
          ${workerFilter}
          ${productFilter}
          ${locationFilter}
          ${statusFilter}
          ${searchFilter}
          ${unassignedFilter}
        GROUP BY fb.stock_entry_date, fb.erp_location_id, l.name, fb.finalized_by, fw.full_name, fb.product_id, fbp.name, fbp.article_code
        ORDER BY fb.stock_entry_date DESC, l.name NULLS LAST, fw.full_name NULLS LAST, fbp.name NULLS LAST
      `);

      type StockEntryHistoryBaleRow = {
        id: number;
        referenceNumber: string | null;
        weightKg: string | number;
        status: string;
        finalizedAt: string | null;
        stockEntryDate: string | null;
        locationName: string;
        workerName: string | null;
        productName: string | null;
        articleCode: string | null;
      };

      type StockEntryHistoryGroupRow = {
        stockEntryDate: string;
        erpLocationId: number | null;
        locationName: string;
        workerId: number | null;
        workerName: string | null;
        productId: number | null;
        productName: string | null;
        articleCode: string | null;
        baleCount: number;
        totalWeight: string | number;
        avgWeight: string | number;
        firstFinalizedAt: string | Date | null;
        lastFinalizedAt: string | Date | null;
        bales: StockEntryHistoryBaleRow[] | null;
      };

      const groups: StockEntryHistoryGroupRow[] = resultRows<StockEntryHistoryGroupRow>(rows);
      const totalBales = groups.reduce((s: number, g) => s + (g.baleCount || 0), 0);
      const totalWeight = groups.reduce((s: number, g) => s + Number(g.totalWeight || 0), 0);

      const PDFDocument = (await import("pdfkit")).default;
      const doc = new PDFDocument({ margin: 40, size: "A4" });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        contentDisposition(`stock-entry-history-${effectiveStart}-to-${effectiveEnd}.pdf`)
      );
      doc.pipe(res);
      const fmtN = (v: string | number | null | undefined, dec = 3) =>
        Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
      const NAVY = "#1F3864";
      const STRIPE = "#F8F8F8";
      const GROUP_BG = "#E8ECF4";
      const { pageW, subY } = pageLayout(doc, NAVY, search, effectiveStart, effectiveEnd);
      doc
        .font("Helvetica-Bold")
        .text(
          `${groups.length} groups   |   ${totalBales} bales   |   ${fmtN(totalWeight, 2)} kg total`,
          40,
          subY + 13
        );
      const { colX, colW, tableTop } = layoutHistoryTable(search, doc, subY, pageW, NAVY);
      doc.fillColor("#000000");
      let y = tableTop + 16;
      for (const g of groups) {
        // page break check — need room for group row + at least one bale row
        if (y > 780) {
          doc.addPage();
          y = 40;
        }
        // group summary row
        doc.rect(40, y, pageW, 14).fill(GROUP_BG);
        doc.fillColor("#000000").font("Helvetica-Bold").fontSize(7.5);
        const resolveDocStockEntryCol = () =>
          doc.text(g.stockEntryDate || "—", colX[0] + 2, y + 3, { width: colW[0] - 4 });
        resolveDocStockEntryCol();
        const resolveDocLocationNameCol = () =>
          doc.text(g.locationName || "—", colX[1] + 2, y + 3, { width: colW[1] - 4 });
        resolveDocLocationNameCol();
        const resolveDocWorkerNameUnassigned = () =>
          doc.text(g.workerName || "Unassigned", colX[2] + 2, y + 3, { width: colW[2] - 4 });
        resolveDocWorkerNameUnassigned();
        const resolveArticleCode = () => (g.articleCode ? `(${g.articleCode})` : "");
        const prodLabel = [g.productName, resolveArticleCode()].filter(Boolean).join(" ");
        const resolveDocProdLabelCol = () => doc.text(prodLabel || "—", colX[3] + 2, y + 3, { width: colW[3] - 4 });
        resolveDocProdLabelCol();
        const resolveDocBaleCountCol = () =>
          doc.text(String(g.baleCount || 0), colX[4] + 2, y + 3, { width: colW[4] - 4, align: "right" });
        resolveDocBaleCountCol();
        doc.text(fmtN(g.totalWeight, 3), colX[5] + 2, y + 3, { width: colW[5] - 4, align: "right" });
        doc.text(fmtN(g.avgWeight, 3), colX[6] + 2, y + 3, { width: colW[6] - 4, align: "right" });
        y += 14;
        // bale detail rows
        const resolveBales = () => g.bales || [];
        const bales: StockEntryHistoryBaleRow[] = resolveBales();
        for (let bi = 0; bi < bales.length; bi++) {
          if (y > 790) {
            doc.addPage();
            y = 40;
          }
          const b = bales[bi];
          if (bi % 2 === 1) {
            doc.rect(40, y, pageW, 12).fill(STRIPE);
            doc.fillColor("#000000");
          }
          // indent indicator stripe on left
          doc.rect(40, y, 3, 12).fill("#9CB2D8");
          doc.font("Helvetica").fontSize(7);
          doc.fillColor("#333333");
          // Reference number in mono-style slot (Date col)
          const resolveDocReferenceColWidth = () =>
            doc.text(b.referenceNumber || "—", colX[0] + 5, y + 3, { width: colW[0] - 7 });
          resolveDocReferenceColWidth();
          // Location (same as group, skip repeat)
          doc.text("", colX[1] + 2, y + 3, { width: colW[1] - 4 });
          // Worker (same as group)
          doc.text("", colX[2] + 2, y + 3, { width: colW[2] - 4 });
          // Status
          const resolveDocColWidth = () => doc.text(b.status || "—", colX[3] + 2, y + 3, { width: colW[3] - 4 });
          resolveDocColWidth();
          doc.text("1", colX[4] + 2, y + 3, { width: colW[4] - 4, align: "right" });
          doc.text(fmtN(b.weightKg, 3), colX[5] + 2, y + 3, { width: colW[5] - 4, align: "right" });
          doc.fillColor("#000000");
          y += 12;
        }
      }
      // ── Totals footer ─────────────────────────────────────────────────────
      if (y > 770) {
        doc.addPage();
        y = 40;
      }
      y += 4;
      doc.moveTo(40, y).lineTo(555, y).lineWidth(0.5).strokeColor("#888888").stroke();
      y += 5;
      doc.rect(40, y, pageW, 16).fill(NAVY);
      doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(8);
      doc.text("TOTAL", colX[0] + 2, y + 4, { width: 200 });
      doc.text(String(totalBales), colX[4] + 2, y + 4, { width: colW[4] - 4, align: "right" });
      doc.text(fmtN(totalWeight, 3), colX[5] + 2, y + 4, { width: colW[5] - 4, align: "right" });
      doc.end();
    } catch (error: unknown) {
      logger.error("Error exporting stock entry history PDF:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
