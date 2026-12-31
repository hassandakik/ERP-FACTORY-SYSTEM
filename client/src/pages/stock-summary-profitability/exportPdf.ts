import { createPdfExportDocument } from "@/lib/exportFile";
import { facts, isFigure } from "./exportFileParts";
import type { ExportFile, ExportRow } from "./exportFileParts";

const ARABIC = /[\u0600-\u06ff]/;
const ARABIC_FONT = "Amiri";

/** The standard fonts have no Arabic, no star in a company name and no narrow space of a French number. */
const printable = (text: string) =>
  text
    .replace(/[\u202f\u2009]/g, " ")
    .replace(/[^\u0020-\u00ff\u0600-\u06ff–—•…‘’“”]/g, "")
    .trim();

/** Figures and Latin names keep the standard font; only text in Arabic takes the Arabic one, which has no bold. */
const lookOf = (text: string, strong: boolean) =>
  ARABIC.test(text)
    ? { font: ARABIC_FONT, fontStyle: "normal" as const }
    : { font: "helvetica", fontStyle: strong ? ("bold" as const) : ("normal" as const) };

type PdfDocument = Awaited<ReturnType<typeof createPdfExportDocument>>;

async function addArabicFont(doc: PdfDocument) {
  const response = await fetch("/fonts/amiri-regular.ttf");
  if (!response.ok) throw new Error(`PDF font: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let start = 0; start < bytes.length; start += 32768) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 32768));
  }
  doc.addFileToVFS("Amiri-Regular.ttf", btoa(binary));
  doc.addFont("Amiri-Regular.ttf", ARABIC_FONT, "normal");
}

const MARGIN = 10;
const PAGE_END = 180;

/** Writes lines of text down the page and keeps the place where the next one goes. */
function textWriter(doc: PdfDocument, rtl: boolean) {
  const width = doc.internal.pageSize.getWidth() - 2 * MARGIN;
  const place = { y: 14 };
  const write = (value: string, size: number, strong = false) => {
    const text = printable(value);
    const { font, fontStyle } = lookOf(text, strong);
    doc.setFont(font, fontStyle).setFontSize(size);
    const lines: string[] = doc.splitTextToSize(text, width);
    const arabic = { isInputVisual: false, isOutputVisual: true, isInputRtl: true, isOutputRtl: false };
    doc.text(lines, rtl ? MARGIN + width : MARGIN, place.y, {
      align: rtl ? "right" : "left",
      ...(ARABIC.test(text) && arabic),
    });
    place.y += lines.length * size * 0.45 + 1;
  };
  return { place, write };
}

export async function createPdf(file: ExportFile, rtl: boolean) {
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = await createPdfExportDocument({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  if (ARABIC.test(JSON.stringify(file))) await addArabicFont(doc);
  const { place, write } = textWriter(doc, rtl);
  write(file.title, 14, true);
  write(file.subtitle, 9);
  if (file.filters.length) write(facts(file), 8);
  for (const note of file.notes) write(note, 7);

  const ordered = <T>(cells: T[]) => (rtl ? [...cells].reverse() : cells);
  const textSide = rtl ? ("right" as const) : ("left" as const);
  const figureSide = rtl ? ("left" as const) : ("right" as const);
  const cell = (text: string, strong: boolean, indented = false) => ({
    content: printable(text),
    styles: {
      ...lookOf(text, strong),
      ...(indented && { cellPadding: { top: 1, bottom: 1, left: rtl ? 1 : 4, right: rtl ? 4 : 1 } }),
    },
  });
  const body = (row: ExportRow) =>
    ordered(
      row.cells.map(({ text }, index) => cell(text, row.strong === true, index === 0 && row.parent !== undefined))
    );
  for (const table of file.tables) {
    if (place.y > PAGE_END) {
      doc.addPage();
      place.y = 14;
    }
    place.y += 4;
    write(table.title, 10, true);
    const sides = ordered(table.columns.map((column) => (isFigure(column) ? figureSide : textSide)));
    autoTable(doc, {
      theme: "grid",
      startY: place.y,
      head: [ordered(table.columns.map((column) => cell(column.label, true)))],
      body: table.rows.map(body),
      foot: table.total && [ordered(table.total.map(({ text }) => cell(text, true)))],
      showFoot: "lastPage",
      margin: { left: MARGIN, right: MARGIN },
      styles: { fontSize: table.columns.length > 12 ? 5.5 : 7, cellPadding: 1, overflow: "linebreak", textColor: 20 },
      headStyles: { fillColor: [46, 59, 78], textColor: 255 },
      footStyles: { fillColor: [232, 236, 242], textColor: 20 },
      didParseCell: ({ column, cell: drawn }) => {
        drawn.styles.halign = sides[column.index];
      },
      didDrawPage: ({ cursor }) => {
        place.y = cursor?.y ?? place.y;
      },
    });
  }
  return doc;
}
