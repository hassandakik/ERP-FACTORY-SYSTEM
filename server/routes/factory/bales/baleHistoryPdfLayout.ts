import { isRoleIn, MANAGEMENT_ROLES } from "@shared/roleGroups";
import { PDF } from "@shared/reportColors";
import { drawCompanyLogo, pdfCompanyName } from "../../../lib/pdfDocument";
import { createPdfTable } from "../../../lib/pdfTable";
import { normalizeSearchText } from "@shared/searchNormalization";
import type { Request } from "express";
import { sql } from "drizzle-orm";

export function startHistoryTable(search: string, doc: PDFKit.PDFDocument, subY: number, NAVY: string) {
  if (search)
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(PDF.muted)
      .text(`Search filter: "${search}"`, 40, subY + 26);
  doc.y = subY + (search ? 44 : 32);
  return createPdfTable(doc, {
    columns: [
      { header: "Date", width: 78 },
      { header: "Location", width: 100 },
      { header: "Worker", width: 100 },
      { header: "Product", width: 102 },
      { header: "Bales", width: 38, align: "right" },
      { header: "Total KG", width: 42, align: "right" },
      { header: "Avg KG", width: 55, align: "right" },
    ],
    fontSize: 7,
    rowHeight: 12,
    header: { fill: NAVY, color: PDF.white, fontSize: 7.5, height: 14 },
    stripe: PDF.panel,
  });
}

export function pageLayout(doc: PDFKit.PDFDocument, NAVY: string, search: string, period: string, printedOn: string) {
  const pageW = 515; // usable width with 40px margin each side

  // ── Logo above header ────────────────────────────────────────────────
  drawCompanyLogo(doc, { width: 200, y: 10 });

  // ── Header bar ──────────────────────────────────────────────────────
  doc.rect(40, 100, pageW, 44).fill(NAVY);
  doc.fillColor(PDF.white).font("Helvetica-Bold").fontSize(13).text("Stock Entry History", 44, 105, { width: 340 });
  doc
    .font("Helvetica")
    .fontSize(8)
    .text(pdfCompanyName(doc) || "Factory Bales Report", 44, 120, { width: 300 });
  const generatedStr = `Generated: ${printedOn}`;
  doc.fontSize(8).text(generatedStr, 400, 120, { width: 155, align: "right" });

  // ── Sub-header: period & summary ─────────────────────────────────────
  const subY = 154;
  doc.fillColor(PDF.ink).font("Helvetica").fontSize(9);
  doc.text(search ? "Period: All dates (reference search)" : `Period: ${period}`, 40, subY);
  return { subY };
}

export function buildSearchFilter(
  search: string,
  startDate: string,
  endDate: string,
  effectiveStart: string,
  effectiveEnd: string
) {
  return search && !startDate && !endDate
    ? sql``
    : sql`AND fb.stock_entry_date >= ${effectiveStart} AND fb.stock_entry_date <= ${effectiveEnd}`;
}

export function buildStatusFilter(status: string, search: string, includeUnassigned: string, isPrivileged: boolean) {
  const statusFilter = status ? sql`AND fb.status = ${status}` : sql``;
  const searchFilter = search
    ? sql`AND (
            LOWER(fb.reference_number) LIKE ${"%" + String(search).toLowerCase() + "%"}
            OR regexp_replace(lower(coalesce(fb.reference_number, '')), '[^[:alnum:]]+', '', 'g') LIKE ${"%" + normalizeSearchText(search) + "%"}
          )`
    : sql``;
  const unassignedFilter = includeUnassigned === "false" ? sql`AND fb.finalized_by IS NOT NULL` : sql``;
  const deletedFilter = isPrivileged && search ? sql`` : sql`AND fb.status NOT IN ('DELETED', 'REMOVED')`;
  return { statusFilter, searchFilter, unassignedFilter, deletedFilter };
}

export function resolveDateRange(
  startDate: string,
  today: string,
  endDate: string,
  workerId: string,
  productId: string
) {
  const effectiveStart = startDate || today;
  const effectiveEnd = endDate || today;

  const workerFilter = workerId ? sql`AND fb.finalized_by = ${parseInt(workerId)}` : sql``;
  const productFilter = productId ? sql`AND fb.product_id = ${parseInt(productId)}` : sql``;
  return { effectiveStart, effectiveEnd, workerFilter, productFilter };
}

export function readRole(req: Request) {
  const userRole = (req.session.currentRole as string) || (req.session.factoryRole as string) || "";
  const isPrivileged = isRoleIn(MANAGEMENT_ROLES, userRole);
  return isPrivileged;
}
