/**
 * Printable HTML for the invoice and session loading reports.
 *
 * Kept apart from the route handlers: these functions only format data the
 * handlers already loaded and scoped to the company, and every user-entered
 * value is passed through escapeHtml.
 */
import { PRINT, brandCssVariables, reportPrintCss } from "@shared/printStyles";
import type { CompanyDocumentIdentity } from "../../../services/companyDocumentIdentity";
import { escapeHtml } from "@shared/escapeHtml";
import { sumMoney, toMoney } from "../../../lib/money";
import type { buildLoadingSummary } from "../../../services/factory/invoice-loading/invoiceLoadingRecords";

export type LoadingSummary = NonNullable<Awaited<ReturnType<typeof buildLoadingSummary>>>;

interface ReportBale {
  baleReference: string;
  articleCode?: string | null;
  productName?: string | null;
  weightKg: string | null;
}

const LOADING_CSS = `
  ${reportPrintCss({ margin: "12mm", fontSize: "11px" })}
  .header { border-bottom: 2px solid ${PRINT.brand}; padding-bottom: 8px; margin-bottom: 14px; }
  .header p { color: ${PRINT.muted}; margin: 2px 0 0; }
  .meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
  .meta-box { background: ${PRINT.panel}; border: 1px solid ${PRINT.line}; border-radius: 3px; padding: 6px 10px; }
  .lbl { font-size: 9px; text-transform: uppercase; }
  .meta-box .lbl { color: ${PRINT.muted}; }
  .meta-box .val { font-weight: 700; margin-top: 2px; }
  .totals { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 10px; margin-bottom: 14px; }
  .total-box { border-radius: 4px; padding: 10px; text-align: center; }
  .total-box .num { font-size: 26px; font-weight: 800; line-height: 1; text-align: center; }
  .total-all { background: ${PRINT.brandSoft}; color: ${PRINT.brand}; }
  .total-loaded, .total-remaining.done, .all-done { background: ${PRINT.successSoft}; color: ${PRINT.success}; }
  .total-remaining { background: ${PRINT.warningSoft}; color: ${PRINT.warning}; }
  .section-title { color: ${PRINT.brand}; font-weight: 700; margin: 12px 0 4px; break-after: avoid; }
  .status-completed, .badge-loaded { color: ${PRINT.success}; font-weight: 700; }
  .status-open { color: ${PRINT.info}; font-weight: 700; }
  .status-cancelled { color: ${PRINT.muted}; }
  .badge-pending { color: ${PRINT.warning}; font-weight: 700; }
  .all-done { padding: 8px 12px; border-radius: 3px; font-weight: 700; text-align: center; margin-bottom: 12px; }
`;

/** The company's accent colour, for the root element. */
function brandStyle(company: CompanyDocumentIdentity): string {
  return brandCssVariables(company.appearance.accentColor)
    .map(([name, color]) => `${name}:${color}`)
    .join(";");
}

export function renderInvoiceLoadingReportHtml(summary: LoadingSummary, company: CompanyDocumentIdentity): string {
  const inv = summary.invoice;
  const remainingBales = summary.invoiceBales.filter((b) => !b.loaded);
  const loadedBales = summary.invoiceBales.filter((b) => b.loaded);
  return `<!DOCTYPE html><html style="${brandStyle(company)}"><head><meta charset="utf-8">
<title>Loading Report - ${escapeHtml(inv.invoiceNumber || "#" + inv.id)}</title>
<style>${LOADING_CSS}</style></head><body>

<div class="header">
  <h1>INVOICE LOADING REPORT</h1>
  <p>${escapeHtml(company.heading)} · Generated ${new Date().toLocaleString()}</p>
</div>

<div class="meta-grid">
  <div class="meta-box"><div class="lbl">Invoice</div><div class="val">${escapeHtml(inv.invoiceNumber || "#" + inv.id)}</div></div>
  <div class="meta-box"><div class="lbl">Customer</div><div class="val">${escapeHtml(inv.customerName || "—")}</div></div>
  <div class="meta-box"><div class="lbl">Date</div><div class="val">${escapeHtml(inv.orderDate || "—")}</div></div>
  <div class="meta-box"><div class="lbl">Status</div><div class="val">${escapeHtml(inv.status || "—")}</div></div>
</div>

<div class="totals">
  <div class="total-box total-all"><div class="num">${summary.totals.invoiceBales}</div><div class="lbl">Invoice Bales</div></div>
  <div class="total-box total-loaded"><div class="num">${summary.totals.alreadyLoaded}</div><div class="lbl">Loaded</div></div>
  <div class="total-box total-remaining${summary.totals.remaining === 0 ? " done" : ""}"><div class="num">${summary.totals.remaining}</div><div class="lbl">Remaining</div></div>
</div>

<div class="section-title">SUMMARY BY ARTICLE</div>
<table>
  <thead><tr><th>Article Code</th><th>Product Name</th><th class="num">Invoice Qty</th><th class="num">Loaded</th><th class="num">Remaining</th><th class="num">Progress</th></tr></thead>
  ${summary.lines
    .map((l) => {
      const pct = l.invoiceQty > 0 ? Math.round((l.alreadyLoaded / l.invoiceQty) * 100) : 0;
      return `<tr${l.remaining === 0 ? ' class="loaded-row"' : ""}><td>${escapeHtml(l.articleCode)}</td><td>${escapeHtml(l.productName || "")}</td><td class="num">${l.invoiceQty}</td><td class="num">${l.alreadyLoaded}</td><td class="num ${l.remaining === 0 ? "badge-loaded" : "badge-pending"}">${l.remaining}</td><td class="num">${pct}%</td></tr>`;
    })
    .join("")}
</table>

<div class="section-title">LOADING SESSIONS (${summary.sessions.length})</div>
<table>
  <thead><tr><th>#</th><th>Status</th><th>Truck</th><th>Driver</th><th>Started</th><th>Completed</th><th class="num">Bales</th></tr></thead>
  ${summary.sessions.map((s, i) => `<tr><td>${i + 1}</td><td class="status-${escapeHtml(s.status.toLowerCase())}">${escapeHtml(s.status)}</td><td>${escapeHtml(s.truckNo || "—")}</td><td>${escapeHtml(s.driverName || "—")}</td><td>${s.startedAt ? new Date(s.startedAt).toLocaleString() : ""}</td><td>${s.completedAt ? new Date(s.completedAt).toLocaleString() : "—"}</td><td class="num">${s.totalBales}</td></tr>`).join("")}
</table>

<div class="section-title">LOADED BALES (${loadedBales.length})</div>
<table>
  <thead><tr><th>#</th><th>Bale Reference</th><th>Article Code</th><th>Product Name</th><th class="num">Weight (kg)</th><th class="num">Session</th></tr></thead>
  ${loadedBales.map((b, i) => `<tr class="loaded-row"><td>${i + 1}</td><td>${escapeHtml(b.baleReference)}</td><td>${escapeHtml(b.articleCode || "")}</td><td>${escapeHtml(b.productName || "")}</td><td class="num">${toMoney(b.weightKg).toFixed(3)}</td><td class="num">${b.loadedSessionId ? "#" + b.loadedSessionId : ""}</td></tr>`).join("")}
  <tr class="total"><td colspan="4">Total loaded</td><td class="num">${sumMoney(loadedBales.map((b) => b.weightKg)).toFixed(3)}</td><td class="num">${loadedBales.length} bales</td></tr>
</table>

<div class="section-title">REMAINING BALES TO LOAD (${remainingBales.length})</div>
${
  remainingBales.length === 0
    ? `<div class="all-done">All bales have been loaded.</div>`
    : `<table>
  <thead><tr><th>#</th><th>Bale Reference</th><th>Article Code</th><th>Product Name</th><th class="num">Weight (kg)</th></tr></thead>
  ${remainingBales.map((b, i) => `<tr class="remaining-row"><td>${i + 1}</td><td>${escapeHtml(b.baleReference)}</td><td>${escapeHtml(b.articleCode || "")}</td><td>${escapeHtml(b.productName || "")}</td><td class="num">${toMoney(b.weightKg).toFixed(3)}</td></tr>`).join("")}
  <tr class="total"><td colspan="4">Total remaining</td><td class="num">${sumMoney(remainingBales.map((b) => b.weightKg)).toFixed(3)} kg · ${remainingBales.length} bales</td></tr>
</table>`
}

</body></html>`;
}

export interface SessionLoadingReportInput {
  pdfTitle: string;
  session: {
    id: number;
    companyId: number;
    invoiceId: number;
    truckNo?: string | null;
    driverName?: string | null;
    status: string;
    notes?: string | null;
    startedAt?: Date | string | null;
    completedAt?: Date | string | null;
  };
  invoice?: { invoiceNumber?: string | null; customerName?: string | null } | null;
  sessionBales: Array<ReportBale & { scannedAt?: Date | string | null }>;
  remainingBales: ReportBale[];
}

export function renderSessionLoadingReportHtml(
  { pdfTitle, session, invoice, sessionBales, remainingBales }: SessionLoadingReportInput,
  company: CompanyDocumentIdentity
): string {
  return `<!DOCTYPE html><html style="${brandStyle(company)}"><head><meta charset="utf-8">
<title>${escapeHtml(pdfTitle || `Loading Session #${session.id}`)}</title>
<style>${LOADING_CSS}</style></head><body>

<div class="header">
  <h1>LOADING SESSION #${session.id}</h1>
  <p>${escapeHtml(company.heading)} · Generated ${new Date().toLocaleString()}</p>
</div>

<div class="meta-grid">
  <div class="meta-box"><div class="lbl">Invoice</div><div class="val">${escapeHtml(invoice?.invoiceNumber || "#" + session.invoiceId)}</div></div>
  <div class="meta-box"><div class="lbl">Customer</div><div class="val">${escapeHtml(invoice?.customerName || "—")}</div></div>
  <div class="meta-box"><div class="lbl">Truck No</div><div class="val">${escapeHtml(session.truckNo || "—")}</div></div>
  <div class="meta-box"><div class="lbl">Driver</div><div class="val">${escapeHtml(session.driverName || "—")}</div></div>
  <div class="meta-box"><div class="lbl">Status</div><div class="val">${escapeHtml(session.status)}</div></div>
  <div class="meta-box"><div class="lbl">Started</div><div class="val">${session.startedAt ? new Date(session.startedAt).toLocaleString() : "—"}</div></div>
  <div class="meta-box"><div class="lbl">Completed</div><div class="val">${session.completedAt ? new Date(session.completedAt).toLocaleString() : "—"}</div></div>
  <div class="meta-box"><div class="lbl">Notes</div><div class="val">${escapeHtml(session.notes || "—")}</div></div>
</div>

<div class="totals">
  <div class="total-box total-loaded"><div class="num">${sessionBales.length}</div><div class="lbl">Scanned This Session</div></div>
  <div class="total-box total-remaining${remainingBales.length === 0 ? " done" : ""}"><div class="num">${remainingBales.length}</div><div class="lbl">Remaining Overall</div></div>
</div>

<div class="section-title">SCANNED BALES (${sessionBales.length})</div>
<table>
  <thead><tr><th>#</th><th>Bale Reference</th><th>Article Code</th><th>Product Name</th><th class="num">Weight (kg)</th><th>Scanned At</th></tr></thead>
  ${sessionBales.map((b, i) => `<tr class="loaded-row"><td>${i + 1}</td><td>${escapeHtml(b.baleReference)}</td><td>${escapeHtml(b.articleCode || "")}</td><td>${escapeHtml(b.productName || "")}</td><td class="num">${toMoney(b.weightKg).toFixed(3)}</td><td>${b.scannedAt ? new Date(b.scannedAt).toLocaleString() : ""}</td></tr>`).join("")}
  <tr class="total"><td colspan="4">Total</td><td class="num">${sumMoney(sessionBales.map((b) => b.weightKg)).toFixed(3)}</td><td>${sessionBales.length} bales</td></tr>
</table>

<div class="section-title">REMAINING BALES TO LOAD (${remainingBales.length})</div>
${
  remainingBales.length === 0
    ? `<div class="all-done">All bales for this invoice have been loaded.</div>`
    : `<table>
  <thead><tr><th>#</th><th>Bale Reference</th><th>Article Code</th><th>Product Name</th><th class="num">Weight (kg)</th></tr></thead>
  ${remainingBales.map((b, i) => `<tr class="remaining-row"><td>${i + 1}</td><td>${escapeHtml(b.baleReference)}</td><td>${escapeHtml(b.articleCode || "")}</td><td>${escapeHtml(b.productName || "")}</td><td class="num">${toMoney(b.weightKg).toFixed(3)}</td></tr>`).join("")}
  <tr class="total"><td colspan="4">Total remaining</td><td class="num">${sumMoney(remainingBales.map((b) => b.weightKg)).toFixed(3)} kg · ${remainingBales.length} bales</td></tr>
</table>`
}

</body></html>`;
}
