import { printDocument } from "@/lib/printDocument";
import {
  createStockEntryHistoryExcelExport,
  type StockEntryHistoryReportsInput,
} from "./createStockEntryHistoryExcelExport";
import { buildWorkerMatrixPrintData } from "./buildWorkerMatrixPrintData";
import { groupBalesByWorker } from "./groupBalesByWorker";
import type { BaleDetail } from "./types";

function workerDetailRowsHtml(byWorker: Map<string, BaleDetail[]>, sortedWorkers: string[]): string {
  let detailRowsHtml = "";
  for (const worker of sortedWorkers) {
    const bales = (byWorker.get(worker) ?? []).sort((a, b) => (a.productName || "").localeCompare(b.productName || ""));
    const workerBaleCount = bales.length;
    const workerTotalKg = bales.reduce((s, b) => s + parseFloat(b.weightKg || "0"), 0);

    bales.forEach((b, idx) => {
      const isFirst = idx === 0;
      const isLast = idx === bales.length - 1;
      const productLabel = b.productName
        ? b.articleCode
          ? `${b.productName} (${b.articleCode})`
          : b.productName
        : "—";
      const evenOdd = idx % 2 === 0 ? "#fff" : "#f8fafc";
      detailRowsHtml += `<tr style="background:${evenOdd};">
          <td class="ref">${b.referenceNumber || "—"}</td>
          <td class="worker">${isFirst ? `<span class="worker-name">${worker}</span>` : ""}</td>
          <td class="prod">${productLabel}</td>
          <td class="wt">${parseFloat(b.weightKg || "0").toFixed(0)}</td>
          <td class="total-pp">${isLast ? `<strong>${workerBaleCount}</strong><br/><span class="total-kg">${workerTotalKg.toFixed(0)} kg</span>` : ""}</td>
        </tr>`;
    });
  }
  return detailRowsHtml;
}

export function createStockEntryHistoryReports({
  filteredGroups,
  fetchGroupsWithBales,
  fromDate,
  toDate,
}: StockEntryHistoryReportsInput) {
  const excelExport = createStockEntryHistoryExcelExport(filteredGroups, fetchGroupsWithBales, fromDate, toDate);
  const { exportExcel } = excelExport;

  async function handlePrintMatrix() {
    const matrixData = await buildWorkerMatrixPrintData(filteredGroups, fetchGroupsWithBales);
    if (matrixData.done) return matrixData.value;
    const { cols, rows, grandTotal, fontSize, headerCells, dataRows, totalCells } = matrixData;

    // Column widths: product = 12%, total = 7%, workers share the remaining 81%
    const workerColPct = Math.max(2, Math.floor(81 / Math.max(cols.length, 1)));

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <title>Worker Matrix — ${fromDate} to ${toDate}</title>
  <style>
    @page { size: landscape; margin: 8mm 7mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', Arial, sans-serif; font-size: ${fontSize}px; color: #1e293b; background: #fff; }

    .header { margin-bottom: 5px; display: flex; align-items: flex-end; justify-content: space-between; border-bottom: 2px solid #2563eb; padding-bottom: 3px; }
    .header-left h1 { font-size: ${fontSize + 2.5}px; font-weight: 800; color: #1e3a8a; letter-spacing: -0.3px; }
    .header-left .sub { font-size: ${fontSize - 0.5}px; color: #475569; margin-top: 1px; }
    .header-right { text-align: right; font-size: ${fontSize - 0.5}px; color: #64748b; line-height: 1.5; }
    .header-right strong { color: #1e3a8a; }

    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    thead { display: table-header-group; }
    th, td { border: 1px solid #e2e8f0; padding: 2px 3px; overflow: hidden; }
    th { color: #fff; font-weight: 700; text-align: center; font-size: ${fontSize}px; line-height: 1.3; }
    th.prod-h { background: #1e3a8a; text-align: left; width: 12%; }
    th.wc { width: ${workerColPct}%; }
    th.total-h { background: #0369a1; width: 7%; }

    td.prod { text-align: left; font-weight: 500; word-break: break-word; color: #1e293b; font-size: ${fontSize}px; line-height: 1.3; }
    .code { color: #64748b; font-size: ${Math.max(6.5, fontSize - 1.5)}px; font-weight: 400; }
    td.num { text-align: center; font-size: ${fontSize}px; }
    td.total-col { font-weight: 800; text-align: center; }

    tr.totals-row td { font-weight: 800; border-color: #1e3a8a; }
    tr.totals-row td.prod-total { background: #1e3a8a; color: #fff; text-align: left; }
    tr.totals-row td.grand { background: #0369a1; color: #fff; text-align: center; font-weight: 800; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      <h1>Worker Bale Matrix</h1>
      <div class="sub">Stock Entry History &nbsp;&middot;&nbsp; ${fromDate} &rarr; ${toDate}</div>
    </div>
    <div class="header-right">
      <strong>${cols.length}</strong> worker${cols.length !== 1 ? "s" : ""} &nbsp;|&nbsp;
      <strong>${rows.length}</strong> product${rows.length !== 1 ? "s" : ""} &nbsp;|&nbsp;
      <strong>${grandTotal}</strong> bales total
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th class="prod-h">Product / Article</th>
        ${headerCells}
        <th class="total-h">Total</th>
      </tr>
    </thead>
    <tbody>
      ${dataRows}
      <tr class="totals-row">
        <td class="prod-total">TOTAL</td>
        ${totalCells}
        <td class="grand">${grandTotal}</td>
      </tr>
    </tbody>
  </table>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

    // The page prints itself on load (its own script), so the helper only opens it.
    printDocument(html, { features: "width=1200,height=800", print: false });
  }

  async function handleExportWorkerPDF() {
    const workerGroups = await groupBalesByWorker(filteredGroups, fetchGroupsWithBales);
    if (workerGroups.done) return workerGroups.value;
    const { byWorker, sortedWorkers } = workerGroups;

    // Build detail rows (grouped by worker, bales sorted by product)
    const detailRowsHtml = workerDetailRowsHtml(byWorker, sortedWorkers);

    // Summary — sorted by bale count descending
    const summaryRows = sortedWorkers
      .map((w) => {
        const bales = byWorker.get(w) ?? [];
        const count = bales.length;
        const totalKg = bales.reduce((s, b) => s + parseFloat(b.weightKg || "0"), 0);
        return { worker: w, count, totalKg };
      })
      .sort((a, b) => b.count - a.count);

    const grandBales = summaryRows.reduce((s, r) => s + r.count, 0);
    const grandKg = summaryRows.reduce((s, r) => s + r.totalKg, 0);

    const summaryRowsHtml = summaryRows
      .map(
        (r, idx) => `
      <tr style="background:${idx % 2 === 0 ? "#fff" : "#f8fafc"};">
        <td class="sum-worker">${r.worker}</td>
        <td class="sum-num">${r.count}</td>
        <td class="sum-num">${r.totalKg.toFixed(0)}</td>
      </tr>`
      )
      .join("");

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <title>Worker Bales Report — ${fromDate} to ${toDate}</title>
  <style>
    @page { size: portrait; margin: 10mm 8mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 9px; color: #1e293b; background: #fff; }

    .page-header { display: flex; align-items: flex-end; justify-content: space-between; border-bottom: 2px solid #1e3a8a; padding-bottom: 4px; margin-bottom: 8px; }
    .page-header h1 { font-size: 13px; font-weight: 800; color: #1e3a8a; }
    .page-header .sub { font-size: 8.5px; color: #64748b; margin-top: 2px; }
    .page-header .meta { text-align: right; font-size: 8px; color: #64748b; line-height: 1.6; }

    table { width: 100%; border-collapse: collapse; }
    th { background: #1e3a8a; color: #fff; font-weight: 700; padding: 3px 5px; text-align: left; font-size: 8.5px; border: 1px solid #c8d5e8; }
    th.r { text-align: right; }
    td { padding: 2px 5px; border: 1px solid #e2e8f0; vertical-align: middle; font-size: 8.5px; }

    td.ref { font-family: monospace; font-size: 7.5px; color: #334155; white-space: nowrap; }
    td.worker { min-width: 60px; }
    .worker-name { font-weight: 700; color: #1e3a8a; }
    td.prod { color: #334155; }
    td.wt { text-align: right; font-variant-numeric: tabular-nums; }
    td.total-pp { text-align: center; font-size: 8px; color: #0369a1; border-left: 2px solid #bae6fd; }
    .total-kg { font-size: 7px; color: #64748b; }

    .page-break { page-break-before: always; }
    .section-title { font-size: 12px; font-weight: 700; color: #1e3a8a; margin-bottom: 6px; border-bottom: 1.5px solid #1e3a8a; padding-bottom: 3px; }

    td.sum-worker { font-weight: 600; }
    td.sum-num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 500; }
    tr.grand-total td { background: #1e3a8a !important; color: #fff; font-weight: 700; }
    tr.grand-total td.sum-num { text-align: right; }
  </style>
</head>
<body>
  <div class="page-header">
    <div>
      <h1>Worker Bales Report</h1>
      <div class="sub">Stock Entry History &nbsp;&middot;&nbsp; ${fromDate} &rarr; ${toDate}</div>
    </div>
    <div class="meta">
      ${sortedWorkers.length} workers &nbsp;|&nbsp; ${grandBales} bales &nbsp;|&nbsp; ${grandKg.toFixed(0)} kg total
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:16%">Reference</th>
        <th style="width:18%">Worker</th>
        <th>Product</th>
        <th class="r" style="width:9%">Weight (kg)</th>
        <th class="r" style="width:14%">Total / Person</th>
      </tr>
    </thead>
    <tbody>
      ${detailRowsHtml}
      <tr style="background:#1e3a8a;color:#fff;font-weight:800;">
        <td colspan="3" style="color:#fff;padding:3px 5px;">TOTAL</td>
        <td style="text-align:right;color:#fff;padding:3px 5px;">${grandKg.toFixed(0)}</td>
        <td style="text-align:center;color:#fff;padding:3px 5px;">${grandBales}</td>
      </tr>
    </tbody>
  </table>

  <div class="page-break"></div>

  <div class="page-header">
    <div>
      <h1>Worker Summary</h1>
      <div class="sub">Stock Entry History &nbsp;&middot;&nbsp; ${fromDate} &rarr; ${toDate}</div>
    </div>
    <div class="meta">
      ${sortedWorkers.length} workers &nbsp;|&nbsp; ${grandBales} bales &nbsp;|&nbsp; ${grandKg.toFixed(0)} kg
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Worker</th>
        <th class="r" style="width:18%">Bales</th>
        <th class="r" style="width:22%">Total Weight (kg)</th>
      </tr>
    </thead>
    <tbody>
      ${summaryRowsHtml}
      <tr class="grand-total">
        <td></td>
        <td class="sum-num">${grandBales}</td>
        <td class="sum-num">${grandKg.toFixed(0)}</td>
      </tr>
    </tbody>
  </table>

  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

    // The page prints itself on load (its own script), so the helper only opens it.
    printDocument(html, { features: "width=900,height=1000", print: false });
  }

  return { exportExcel, handlePrintMatrix, handleExportWorkerPDF };
}
