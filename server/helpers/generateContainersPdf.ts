/**
 * Containers OTW PDF — pdfkit-based tabular report.
 * Dark-themed A3 landscape with company section headers.
 */

import { pdfBytes } from "../lib/pdfDocument";
import { createPdfTable, type PdfTableCell } from "../lib/pdfTable";
import PDFDocument from "pdfkit";
import { pool } from "../db";

// ── Colours ───────────────────────────────────────────────────────────────────
const CLR_BG = "#0f172a";
const CLR_ROW_ALT = "#1e293b";
const CLR_HDR_ROW = "#fbbf24"; // amber company header
const CLR_COL_HDR = "#1e3a5f"; // column header fill
const CLR_COL_LBL = "#93c5fd"; // column header text
const CLR_TEXT = "#f1f5f9";
const CLR_DIM = "#94a3b8";
const CLR_DELAYED = "#f87171";

// ── Types ─────────────────────────────────────────────────────────────────────
interface Row {
  containerNumber: string;
  companyName: string;
  shopName: string | null;
  supplierName: string | null;
  numberPlate: string | null;
  trackingLocation: string | null;
  eta: string | null;
  status: string;
  transporter: string | null;
  agent: string | null;
  trackingDescription: string | null;
  daysDelayed: number | null;
}

export interface ContainersPdfResult {
  buffer: Buffer;
  rowCount: number;
}

// ── Main export ───────────────────────────────────────────────────────────────
export async function generateContainersPdf(): Promise<ContainersPdfResult> {
  const result = await pool.query<{
    container_number: string;
    company_name: string;
    shop_name: string | null;
    supplier_name: string | null;
    number_plate: string | null;
    tracking_location: string | null;
    eta: string | null;
    status: string;
    transporter: string | null;
    agent: string | null;
    tracking_description: string | null;
  }>(
    `SELECT c.container_number,
            co.name          AS company_name,
            c.shop_name,
            s.legal_name     AS supplier_name,
            c.number_plate,
            c.tracking_location,
            c.eta::text      AS eta,
            c.status,
            c.transporter,
            c.agent,
            c.tracking_description
     FROM containers c
     JOIN companies co ON co.id = c.company_id
     LEFT JOIN suppliers s ON s.id = c.supplier_id
     WHERE UPPER(c.status) NOT IN ('DELIVERED','CLOSED','CANCELLED','OFFLOADED')
       AND c.deleted_at IS NULL
     ORDER BY co.name, c.shop_name NULLS LAST, c.container_number`
  );

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const rows: Row[] = result.rows.map((r) => {
    let daysDelayed: number | null = null;
    if (r.eta && !r.number_plate) {
      const etaDate = new Date(r.eta);
      if (!isNaN(etaDate.getTime())) {
        const diff = Math.floor((today.getTime() - etaDate.getTime()) / 86400000);
        daysDelayed = diff > 0 ? diff : null;
      }
    }
    return {
      containerNumber: r.container_number,
      companyName: r.company_name,
      shopName: r.shop_name,
      supplierName: r.supplier_name,
      numberPlate: r.number_plate,
      trackingLocation: r.tracking_location,
      eta: r.eta ? r.eta.substring(0, 10) : null,
      status: r.status,
      transporter: r.transporter,
      agent: r.agent,
      trackingDescription: r.tracking_description,
      daysDelayed,
    };
  });

  // Group by company
  const grouped: { companyName: string; items: Row[] }[] = [];
  for (const row of rows) {
    const last = grouped[grouped.length - 1];
    if (last && last.companyName === row.companyName) {
      last.items.push(row);
    } else {
      grouped.push({ companyName: row.companyName, items: [row] });
    }
  }

  const buffer = await renderPdf(grouped, rows.length);
  return { buffer, rowCount: rows.length };
}

// ── PDF renderer ──────────────────────────────────────────────────────────────
async function renderPdf(grouped: { companyName: string; items: Row[] }[], totalRows: number): Promise<Buffer> {
  const doc = new PDFDocument({ margin: 24, size: "A3", layout: "landscape" });
  const bytes = pdfBytes(doc);

  const MARGIN = 24;
  const PAGE_W = doc.page.width;
  const PAGE_H = doc.page.height;
  const CONTENT_W = PAGE_W - MARGIN * 2;
  const FS_TITLE = 14;

  const now = new Date();
  const dateStr = now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" });
  const timeStr = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });

  // Fill background on every new page
  function fillBg() {
    doc.rect(0, 0, PAGE_W, PAGE_H).fill(CLR_BG);
  }
  doc.on("pageAdded", fillBg);
  fillBg();

  let y = MARGIN;

  // Title
  doc.font("Helvetica-Bold").fontSize(FS_TITLE).fillColor(CLR_TEXT);
  doc.text(`Containers OTW — ${dateStr} ${timeStr}`, MARGIN, y);
  y += FS_TITLE + 6;
  doc.font("Helvetica").fontSize(8).fillColor(CLR_DIM);
  doc.text(`${totalRows} active container${totalRows !== 1 ? "s" : ""}`, MARGIN, y);
  y += 16;

  doc.y = y;
  const column = (header: string, width: number) => ({ header, width });
  const centered = (header: string, width: number) => ({ header, width, align: "center" as const });
  const table = createPdfTable(doc, {
    columns: [
      centered("#", 22),
      column("Container #", 100),
      column("Supplier", 100),
      column("Shop", 85),
      column("Truck #", 80),
      column("Location", 115),
      centered("ETA", 62),
      centered("Delayed", 50),
      column("Status", 80),
      column("Transporter", 110),
      column("Agent", 90),
      column("Notes", CONTENT_W - 894),
    ],
    fontSize: 7.5,
    rowHeight: 18,
    paddingX: 3,
    paddingY: 5,
    color: CLR_TEXT,
    header: { fill: CLR_COL_HDR, color: CLR_COL_LBL, fontSize: 9, height: 22 },
    stripe: CLR_ROW_ALT,
  });

  let index = 0;
  for (const group of grouped) {
    table.row([{ text: group.companyName, span: 12, align: "left" }], {
      fill: CLR_HDR_ROW,
      color: CLR_BG,
      bold: true,
      fontSize: 9,
      height: 22,
      keepWithNext: 18,
    });
    for (const row of group.items) {
      index++;
      table.row(containerCells(row, index));
    }
  }

  doc.end();
  return bytes;
}

function containerCells(row: Row, index: number): PdfTableCell[] {
  return [
    String(index),
    row.containerNumber,
    row.supplierName ?? "—",
    row.shopName ?? "—",
    row.numberPlate ?? "—",
    row.trackingLocation ?? "—",
    row.eta ?? "—",
    row.daysDelayed ? { text: `+${row.daysDelayed}d`, color: CLR_DELAYED } : "—",
    row.status,
    row.transporter ?? "—",
    row.agent ?? "—",
    row.trackingDescription ?? "—",
  ];
}
