/** Excel, PDF and print output of a report: exactly the figures and columns on the screen, nothing added. */
import {
  cellKind,
  type IntelligenceReport,
  type ReportCell,
  type ReportColumn,
  type ReportKpi,
  type ReportRow,
  type ReportTable,
  type ValueKind,
} from "@shared/factoryIntelligence/report";
import { buildRowsExportSheet, excelSheetName, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import { createPdfExportDocument, exportFileName } from "@/lib/exportFile";
import { printDocument } from "@/lib/printDocument";
import type { CellFormat } from "./useCellFormat";
import { isNumericKind } from "./useCellFormat";

/** Words the report itself does not carry, already in the reader's language. */
export interface ExportLabels {
  summary: string;
  figure: string;
  value: string;
  previous: string;
  basis: string;
  explanation: string;
  notes: string;
  generated: string;
  sources: Record<ReportKpi["source"], string>;
}

export interface ExportInput {
  report: IntelligenceReport;
  tables: readonly ReportTable[];
  kpis: readonly ReportKpi[];
  companyName: string;
  period: string;
  format: CellFormat;
  labels: ExportLabels;
}

const EXCEL_TYPE: Record<ValueKind, RowsExportColumn<unknown>["type"]> = {
  money: "money",
  rate: "unit-price",
  kg: "number",
  bales: "number",
  count: "number",
  percent: "number",
  hours: "number",
  days: "number",
  text: "text",
  date: "text",
};

function excelValue(value: ReportCell | undefined, kind: ValueKind, format: CellFormat): string | number | null {
  if (value === null || value === undefined || value === "") return null;
  if ((kind === "money" || kind === "rate") && typeof value === "number") return format.projection.amount(value);
  return typeof value === "number" ? value : format.cell(value, kind);
}

function tableSheet(
  table: Pick<ReportTable, "title" | "rows" | "columns" | "total">,
  format: CellFormat,
  name: string
) {
  const { total } = table;
  return buildRowsExportSheet<ReportRow>({
    name,
    rows: table.rows,
    columns: table.columns.map((column: ReportColumn) => ({
      header: column.kind === "percent" && !column.label.includes("%") ? `${column.label} %` : column.label,
      type: column.unitKey ? ("number" as const) : EXCEL_TYPE[column.kind],
      ...(!column.unitKey && (column.kind === "money" || column.kind === "rate")
        ? { numberFormatOptions: { currencyCode: format.currencyCode } }
        : {}),
      value: (row: ReportRow) => excelValue(row[column.id], cellKind(column, row), format),
    })),
    footer: total ? table.columns.map((column) => excelValue(total[column.id], column.kind, format)) : undefined,
  });
}

const kpiRows = ({ kpis, format, labels }: ExportInput) =>
  kpis.map((kpi) => [
    kpi.label,
    format.cell(kpi.value, kpi.kind),
    kpi.previous === undefined ? "" : format.cell(kpi.previous, kpi.kind),
    labels.sources[kpi.source],
    kpi.note,
  ]);
const kpiHeads = ({ labels }: ExportInput) => [
  labels.figure,
  labels.value,
  labels.previous,
  labels.basis,
  labels.explanation,
];

export async function exportExcel(input: ExportInput) {
  const { report, tables, format, labels } = input;
  const { exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
  const names = new Set<string>();
  const heads = kpiHeads(input);
  const summary = kpiRows(input);
  await exportOperationalWorkbook({
    title: report.title,
    companyName: input.companyName,
    fileName: exportFileName(report.title, "xlsx", { from: report.period.from ?? undefined, to: report.period.to }),
    currencyCode: format.currencyCode,
    filters: [
      { label: labels.generated, value: format.cell(report.generatedAt.slice(0, 10), "date") },
      ...report.warnings.map((warning) => ({ label: labels.notes, value: warning.message })),
    ],
    sheets: [
      ...(summary.length > 0
        ? [
            buildRowsExportSheet({
              name: excelSheetName(labels.summary, names),
              rows: summary,
              columns: heads.map((header, index) => ({
                header,
                type: "text" as const,
                value: (row: string[]) => row[index],
              })),
            }),
          ]
        : []),
      ...tables.map((table) => tableSheet(table, format, excelSheetName(table.title, names))),
    ],
  });
}

const textRows = (table: Pick<ReportTable, "columns" | "rows">, format: CellFormat) =>
  table.rows.map((row) => table.columns.map((column) => format.cell(row[column.id], cellKind(column, row))));
const totalRow = (table: ReportTable, format: CellFormat) =>
  table.columns.map((column) => {
    const value = table.total?.[column.id];
    return value === null || value === undefined ? "" : format.cell(value, column.kind);
  });

export async function exportPdf(input: ExportInput) {
  const { report, tables, format } = input;
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = await createPdfExportDocument({ orientation: "landscape", unit: "mm", format: "a4" });
  const left = 10;
  doc.setFont("helvetica", "bold").setFontSize(14).text(report.title, left, 14);
  doc.setFont("helvetica", "normal").setFontSize(9).text(`${input.companyName}   ${input.period}`, left, 20);
  let y = 24;
  const styles = {
    theme: "grid" as const,
    styles: { font: "helvetica", fontSize: 7, cellPadding: 1.2, overflow: "linebreak" as const },
    headStyles: { fillColor: [46, 59, 78] as [number, number, number], textColor: 255 },
    footStyles: { fillColor: [232, 236, 242] as [number, number, number], textColor: 20 },
    margin: { left, right: left },
  };
  // Where the last table ended on its page.
  let end = 0;
  const add = (title: string, head: string[], body: string[][], foot?: string[], numeric: number[] = []) => {
    if (y > 180) {
      doc.addPage();
      y = 14;
    }
    doc
      .setFont("helvetica", "bold")
      .setFontSize(10)
      .text(title, left, y + 4);
    autoTable(doc, {
      ...styles,
      startY: y + 6,
      head: [head],
      body,
      foot: foot ? [foot] : undefined,
      didDrawPage: ({ cursor }) => {
        end = cursor?.y ?? end;
      },
      columnStyles: Object.fromEntries(numeric.map((index) => [index, { halign: "right" as const }])),
    });
    y = end + 6;
  };
  if (input.kpis.length > 0) add(input.labels.summary, kpiHeads(input), kpiRows(input));
  if (report.warnings.length > 0)
    add(
      input.labels.notes,
      [input.labels.explanation],
      report.warnings.map((warning) => [warning.message])
    );
  for (const table of tables)
    add(
      table.title,
      table.columns.map((column) => column.label),
      textRows(table, format),
      table.total ? totalRow(table, format) : undefined,
      table.columns.flatMap((column, index) => (isNumericKind(column.kind) ? [index] : []))
    );
  doc.save(exportFileName(report.title, "pdf", { from: report.period.from ?? undefined, to: report.period.to }));
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const row = (tag: "th" | "td", cells: readonly string[], numeric: readonly boolean[] = []) =>
  `<tr>${cells.map((cell, index) => `<${tag}${numeric[index] ? ' class="num"' : ""}>${escapeHtml(cell)}</${tag}>`).join("")}</tr>`;
const section = (title: string, head: string, body: string, foot = "") =>
  `<h2>${escapeHtml(title)}</h2><table><thead>${head}</thead><tbody>${body}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ""}</table>`;

export function reportPrintHtml(input: ExportInput): string {
  const { report, tables, format, labels } = input;
  const direction = document.documentElement.dir === "rtl" ? "rtl" : "ltr";
  const parts = tables.map((table) => {
    const numeric = table.columns.map((column) => isNumericKind(column.kind));
    return section(
      table.title,
      row(
        "th",
        table.columns.map((column) => column.label),
        numeric
      ),
      textRows(table, format)
        .map((cells) => row("td", cells, numeric))
        .join(""),
      table.total ? row("td", totalRow(table, format), numeric) : ""
    );
  });
  const summary =
    input.kpis.length > 0
      ? section(
          labels.summary,
          row("th", kpiHeads(input)),
          kpiRows(input)
            .map((cells) => row("td", cells))
            .join("")
        )
      : "";
  return `<!DOCTYPE html><html dir="${direction}"><head><meta charset="utf-8" /><title>${escapeHtml(report.title)}</title><style>
@page { size: A4 landscape; margin: 10mm; }
body { font: 9pt 'Segoe UI', Tahoma, Arial, 'Noto Sans Arabic', sans-serif; color: #111; margin: 0; }
.title { font-size: 14pt; font-weight: 700; margin: 0; } h2 { font-size: 11pt; margin: 14px 0 4px; }
table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #bbb; padding: 2px 4px; text-align: start; }
th, tfoot td { background: #eceff3; font-weight: 600; } .num { text-align: end; font-variant-numeric: tabular-nums; }
thead { display: table-header-group; } tr { break-inside: avoid; }
</style></head><body><p class="title">${escapeHtml(report.title)}</p><p>${escapeHtml(`${input.companyName} · ${input.period}`)}</p>
${report.warnings.map((warning) => `<p>${escapeHtml(warning.message)}</p>`).join("")}${summary}${parts.join("")}</body></html>`;
}

export function printReport(input: ExportInput) {
  printDocument(reportPrintHtml(input));
}
