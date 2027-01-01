/** Writes the tables of this report to Excel, PDF or paper: the text on the screen, nothing worked out again. */
import { escapeHtml } from "@shared/escapeHtml";
import { reportPrintCss } from "@shared/printStyles";
import { buildRowsExportSheet, excelSheetName, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import { exportFileName } from "@/lib/exportFile";
import { printDocument } from "@/lib/printDocument";
import {
  facts,
  isFigure,
  type ExportCell,
  type ExportColumn,
  type ExportFile,
  type ExportRow,
} from "./exportFileParts";
import { createPdf } from "./exportPdf";

type ExcelColumn = Omit<RowsExportColumn<ExportCell[]>, "currency">;

/** A quantity takes two columns: the number, and its unit. Mixed units have no number, only the text. */
function excelColumns(column: ExportColumn, index: number, file: ExportFile): ExcelColumn[] {
  const { label, kind } = column;
  const amount = (cells: ExportCell[]) => cells[index].amount ?? null;
  if (kind === "text") return [{ header: label, type: "text", value: (cells) => cells[index].text }];
  if (kind === "money") {
    return [{ header: label, type: "money", numberFormatOptions: { currencyCode: file.currency }, value: amount }];
  }
  if (kind === "percent") return [{ header: `${label} %`, type: "number", value: amount }];
  const unit = (cells: ExportCell[]) => (amount(cells) === null ? cells[index].text : (cells[index].unit ?? ""));
  return [
    { header: label, type: "number", value: amount },
    { header: `${label} · ${file.words.unit}`, type: "text", value: unit },
  ];
}

export function excelSheets(file: ExportFile) {
  const names = new Set<string>();
  return file.tables.map((table) => {
    const grouped = table.rows.some((row) => row.parent !== undefined);
    const group: RowsExportColumn<ExportRow> = {
      header: file.words.group,
      type: "text",
      value: (row) => row.parent ?? row.cells[0].text,
    };
    const columns = table.columns.flatMap((column, index) => excelColumns(column, index, file));
    const { total } = table;
    return buildRowsExportSheet<ExportRow>({
      name: excelSheetName(table.title, names),
      rows: table.rows,
      columns: [
        ...(grouped ? [group] : []),
        ...columns.map((column) => ({ ...column, value: (row: ExportRow) => column.value(row.cells) })),
      ],
      footer: total && [...(grouped ? [""] : []), ...columns.map((column) => column.value(total))],
    });
  });
}

export async function writeExcel(file: ExportFile) {
  const { exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
  await exportOperationalWorkbook({
    title: file.title,
    companyName: file.subtitle,
    fileName: exportFileName(file.title, "xlsx", file.period),
    currencyCode: file.currency,
    filters: [...file.filters, ...file.notes.map((note) => ({ label: file.words.notes, value: note }))],
    sheets: excelSheets(file),
  });
}

const readsFromRight = () => document.documentElement.dir === "rtl";

export async function writePdf(file: ExportFile) {
  const doc = await createPdf(file, readsFromRight());
  doc.save(exportFileName(file.title, "pdf", file.period));
}

export function printHtml(file: ExportFile, rtl: boolean): string {
  const cells = (tag: "th" | "td", texts: string[], columns: ExportColumn[], indent = false) =>
    texts
      .map((text, index) => {
        const style = indent && index === 0 ? ' style="padding-inline-start:18px"' : "";
        return `<${tag}${isFigure(columns[index]) ? ' class="num"' : ""}${style}>${escapeHtml(text)}</${tag}>`;
      })
      .join("");
  const texts = (row: readonly ExportCell[]) => row.map((cell) => cell.text);
  const tables = file.tables.map((table) => {
    const { columns, rows, total } = table;
    const body = rows
      .map((row) => {
        const strong = row.strong ? ' style="font-weight:600"' : "";
        return `<tr${strong}>${cells("td", texts(row.cells), columns, row.parent !== undefined)}</tr>`;
      })
      .join("");
    const head = cells(
      "th",
      columns.map((column) => column.label),
      columns
    );
    const foot = total ? `<tfoot><tr>${cells("td", texts(total), columns)}</tr></tfoot>` : "";
    return `<h2>${escapeHtml(table.title)}</h2><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table>`;
  });
  const wide = file.tables.some((table) => table.columns.length > 12);
  const css = reportPrintCss({ landscape: true, fontSize: wide ? "7pt" : "9pt" });
  const notes = file.notes.map((note) => `<p class="muted">${escapeHtml(note)}</p>`).join("");
  return `<!DOCTYPE html><html dir="${rtl ? "rtl" : "ltr"}"><head><meta charset="utf-8" /><title>${escapeHtml(file.title)}</title><style>${css}</style></head><body><div class="title">${escapeHtml(file.title)}</div><p class="subtitle">${escapeHtml(file.subtitle)}</p><p class="muted">${escapeHtml(facts(file))}</p>${notes}${tables.join("")}</body></html>`;
}

export const writePrint = (file: ExportFile) => void printDocument(printHtml(file, readsFromRight()));
