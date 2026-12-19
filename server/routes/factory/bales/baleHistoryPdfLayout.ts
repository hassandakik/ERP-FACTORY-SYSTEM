import { normalizeSearchText } from "@shared/searchNormalization";
import type { Request } from "express";
import { sql } from "drizzle-orm";
import path from "path";
import fs from "fs";

export function layoutHistoryTable(search: string, doc: PDFKit.PDFDocument, subY: number, pageW: number, NAVY: string) {
  if (search)
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor("#555555")
      .text(`Search filter: "${search}"`, 40, subY + 26);
  doc.fillColor("#000000");

  // ── Column layout ────────────────────────────────────────────────────
  // Date | Location | Worker | Product | Bales | Total KG | Avg KG
  const colX = [40, 118, 218, 318, 420, 458, 500];
  const colW = [78, 100, 100, 102, 38, 42, 55];
  const colHdr = ["Date", "Location", "Worker", "Product", "Bales", "Total KG", "Avg KG"];
  const colAln: Array<"left" | "right"> = ["left", "left", "left", "left", "right", "right", "right"];

  const tableTop = subY + (search ? 44 : 32);

  // header row
  doc.rect(40, tableTop, pageW, 14).fill(NAVY);
  doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(7.5);
  colHdr.forEach((h, i) => {
    doc.text(h, colX[i] + 2, tableTop + 3, { width: colW[i] - 4, align: colAln[i] });
  });
  return { colX, colW, tableTop };
}

export function pageLayout(
  doc: PDFKit.PDFDocument,
  NAVY: string,
  search: string,
  effectiveStart: string,
  effectiveEnd: string
) {
  const pageW = 515; // usable width with 40px margin each side

  // ── Logo above header ────────────────────────────────────────────────
  const sehLogoPath = path.join(process.cwd(), "server", "hmd-logo.png");
  if (fs.existsSync(sehLogoPath)) {
    try {
      doc.image(sehLogoPath, (doc.page.width - 200) / 2, 10, { width: 200 });
    } catch {
      // Failure here is non-fatal and the surrounding flow continues deliberately.
    }
  }

  // ── Header bar ──────────────────────────────────────────────────────
  doc.rect(40, 100, pageW, 44).fill(NAVY);
  doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(13).text("Stock Entry History", 44, 105, { width: 340 });
  doc.font("Helvetica").fontSize(8).text("Factory Bales Report", 44, 120, { width: 300 });
  const generatedStr = `Generated: ${new Date().toLocaleDateString("en-GB")}`;
  doc.fontSize(8).text(generatedStr, 400, 120, { width: 155, align: "right" });

  // ── Sub-header: period & summary ─────────────────────────────────────
  const subY = 154;
  doc.fillColor("#000000").font("Helvetica").fontSize(9);
  doc.text(search ? "Period: All dates (reference search)" : `Period: ${effectiveStart}  →  ${effectiveEnd}`, 40, subY);
  return { pageW, subY };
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
  const isPrivileged = ["Admin", "Owner", "Manager", "Developer"].includes(userRole);
  return isPrivileged;
}
