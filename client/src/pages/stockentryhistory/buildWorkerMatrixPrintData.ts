// Extracted from ./reportsLegacy.ts
import { buildWorkerMatrix } from "./utils";
import { type StockEntryHistoryReportsInput } from "./createStockEntryHistoryExcelExport";

export async function buildWorkerMatrixPrintData(
  filteredGroups: StockEntryHistoryReportsInput["filteredGroups"],
  fetchGroupsWithBales: StockEntryHistoryReportsInput["fetchGroupsWithBales"]
) {
  if (filteredGroups.length === 0) return { done: true as const, value: undefined };
  const groupsWithBales = await fetchGroupsWithBales();
  const matrix = buildWorkerMatrix(groupsWithBales);
  const { workers: cols, rows, workerTotals, grandTotal } = matrix;

  // Readable font — minimum 8.5 px regardless of column count
  const fontSize = cols.length > 20 ? 8.5 : cols.length > 14 ? 9.5 : cols.length > 10 ? 10.5 : 11.5;

  // Palette of vivid accent colors for worker columns (cycles if more workers than colors)
  const palette = [
    "#2563eb",
    "#16a34a",
    "#dc2626",
    "#9333ea",
    "#ea580c",
    "#0891b2",
    "#be185d",
    "#65a30d",
    "#7c3aed",
    "#b45309",
    "#0284c7",
    "#15803d",
    "#e11d48",
    "#7e22ce",
    "#c2410c",
    "#0e7490",
    "#9d174d",
    "#4d7c0f",
    "#6d28d9",
    "#92400e",
  ];
  const colColor = (i: number) => palette[i % palette.length];

  // Worker header — split on the last space so two short lines fit the narrow column
  const headerCells = cols
    .map((w, i) => {
      const c = colColor(i);
      const lastSpace = w.lastIndexOf(" ");
      const label = lastSpace > 0 ? `${w.slice(0, lastSpace)}<br/>${w.slice(lastSpace + 1)}` : w;
      return `<th class="wc" style="background:${c};">${label}</th>`;
    })
    .join("");

  // Split "Product Name (CODE)" into two stacked lines to keep the cell narrow
  const prodHtml = (label: string) => {
    const m = label.match(/^(.*)\s\(([^)]+)\)$/);
    if (m) return `${m[1]}<br/><span class="code">${m[2]}</span>`;
    return label;
  };

  const dataRows = rows
    .map((row, idx) => {
      const rowBg = idx % 2 === 0 ? "#ffffff" : "#f1f5f9";
      const cells = cols
        .map((w, i) => {
          const v = row.counts[w] || 0;
          const accent = colColor(i);
          const style =
            v > 0
              ? `style="color:${accent};font-weight:700;background:${rowBg};"`
              : `style="background:${rowBg};color:#cbd5e1;"`;
          return `<td class="num" ${style}>${v > 0 ? v : "&middot;"}</td>`;
        })
        .join("");
      return `<tr>
        <td class="prod" style="background:${rowBg};">${prodHtml(row.productLabel)}</td>
        ${cells}
        <td class="num total-col" style="background:${idx % 2 === 0 ? "#e0f2fe" : "#bae6fd"};">${row.total}</td>
      </tr>`;
    })
    .join("");

  const totalCells = cols
    .map((w, i) => {
      const c = colColor(i);
      return `<td class="num" style="background:${c};color:#fff;">${workerTotals[w] || 0}</td>`;
    })
    .join("");
  return { done: false as const, cols, rows, grandTotal, fontSize, headerCells, dataRows, totalCells };
}
