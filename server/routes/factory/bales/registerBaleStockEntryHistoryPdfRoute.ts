import { createCompanyPdf } from "../../../services/companyPdf";
import { PDF } from "@shared/reportColors";
import type { PdfTable } from "../../../lib/pdfTable";
import { loadFileDates } from "../../../lib/fileDates";
import { streamPdf } from "../../../lib/pdfDocument";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import {
  startHistoryTable,
  pageLayout,
  buildSearchFilter,
  buildStatusFilter,
  resolveDateRange,
  readRole,
} from "./baleHistoryPdfLayout";
// Extracted from ./registerBaleBarcodeLookupRoute.ts

import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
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

      const groups: StockEntryHistoryGroupRow[] = resultRows<StockEntryHistoryGroupRow>(rows);
      const totalBales = groups.reduce((s: number, g) => s + (g.baleCount || 0), 0);
      const totalWeight = groups.reduce((s: number, g) => s + Number(g.totalWeight || 0), 0);

      const printedOn = (await loadFileDates(req.session.userId)).day(new Date());
      const doc = await createCompanyPdf(companyId, { margin: 40, size: "A4" });
      streamPdf(res, doc, `stock-entry-history-${effectiveStart}-to-${effectiveEnd}.pdf`);
      const fmtN = (v: string | number | null | undefined, dec = 3) =>
        Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
      const NAVY = PDF.brand;
      const { subY } = pageLayout(doc, NAVY, search, `${effectiveStart}  →  ${effectiveEnd}`, printedOn);
      doc
        .font("Helvetica-Bold")
        .text(
          `${groups.length} groups   |   ${totalBales} bales   |   ${fmtN(totalWeight, 2)} kg total`,
          40,
          subY + 13
        );
      const table = startHistoryTable(search, doc, subY, NAVY);
      for (const g of groups) {
        drawHistoryGroup(doc, table, g, fmtN);
      }
      table.row([{ text: "TOTAL", span: 4 }, String(totalBales), fmtN(totalWeight, 3)], {
        fill: NAVY,
        color: PDF.white,
        bold: true,
        fontSize: 8,
        height: 16,
        gap: 9,
        line: PDF.muted,
      });
      doc.end();
    } catch (error: unknown) {
      logger.error("Error exporting stock entry history PDF:", { error: error });
      sendHttpError(res, error);
    }
  });
}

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

/** The group's own row, then one row for each of its bales. */
function drawHistoryGroup(
  doc: PDFKit.PDFDocument,
  table: PdfTable,
  g: StockEntryHistoryGroupRow,
  fmtN: (value: string | number | null | undefined, decimals?: number) => string
) {
  table.row(
    [
      g.stockEntryDate || "—",
      g.locationName || "—",
      g.workerName || "Unassigned",
      groupProduct(g),
      String(g.baleCount || 0),
      fmtN(g.totalWeight, 3),
      fmtN(g.avgWeight, 3),
    ],
    { fill: PDF.brandSoft, bold: true, fontSize: 7.5, height: 14, keepWithNext: 12 }
  );
  for (const b of g.bales ?? []) {
    // The location and worker are in the group row above, so the reference takes their place.
    const { y, height } = table.row(
      [{ text: ` ${b.referenceNumber || "—"}`, span: 3 }, b.status || "—", "1", fmtN(b.weightKg, 3)],
      { color: PDF.ink }
    );
    doc.rect(40, y, 3, height).fill(PDF.brandTint);
  }
}

function groupProduct(g: StockEntryHistoryGroupRow): string {
  return [g.productName, g.articleCode ? `(${g.articleCode})` : ""].filter(Boolean).join(" ") || "—";
}
