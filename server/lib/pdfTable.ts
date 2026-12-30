import { PDF } from "@shared/reportColors";
import { containsArabic, createArabicLayout, registerArabicFont } from "./pdfDocument";

type Align = "left" | "center" | "right";

export interface PdfTableColumn {
  header: string;
  width: number;
  align?: Align;
}

/** A value, or a value with its own look. `span` makes it cover the next columns too. */
export type PdfTableCell = string | { text: string; color?: string; bold?: boolean; span?: number; align?: Align };

export interface PdfRowStyle {
  fill?: string;
  color?: string;
  bold?: boolean;
  fontSize?: number;
  height?: number;
  /** Empty space above the row, with a line through it when `line` is a colour. */
  gap?: number;
  line?: string;
  /** Room needed below the row, so a heading is never the last thing on a page. */
  keepWithNext?: number;
}

export interface PdfTableOptions {
  columns: PdfTableColumn[];
  x?: number;
  /** Where the table starts again on a new page, and where a page is full. */
  top?: number;
  bottom?: number;
  fontSize?: number;
  /** The height of a row with one line. It grows by the extra lines of its longest value. */
  rowHeight?: number;
  paddingX?: number;
  paddingY?: number;
  color?: string;
  header?: { fill?: string; color?: string; fontSize?: number; height?: number; line?: string };
  /** The colour behind every second row. */
  stripe?: string;
  /** The colour of the line below each row. */
  rowLine?: string;
  fonts?: { normal: string; bold: string };
  /** The direction of the whole report. Without it, Arabic values sit on the right of their column. */
  direction?: "rtl" | "ltr";
}

export interface PdfTable {
  /** Draws a row and returns where it is, for a report that adds something of its own on top. */
  row(cells: PdfTableCell[], style?: PdfRowStyle): { y: number; height: number };
}

type Look = { bold?: boolean; color: string; fontSize: number };
type Box = { text: string; x: number; width: number; align: Align; look: Look };
type Text = ReturnType<typeof textTools>;

/** Measures and draws one value, in the Arabic font when it needs it. */
function textTools(doc: PDFKit.PDFDocument, { direction, fonts }: Pick<PdfTableOptions, "direction" | "fonts">) {
  const { normal, bold } = fonts ?? { normal: "Helvetica", bold: "Helvetica-Bold" };
  const hasArabicFont = registerArabicFont(doc);
  const arabicLayout = createArabicLayout(doc, direction);
  const isArabic = (text: string) => hasArabicFont && containsArabic(text);
  const setFont = (look: Look) => doc.font(look.bold ? bold : normal).fontSize(look.fontSize);

  /** The Arabic value, or as much of it as fits the height, ending in dots. */
  const fitArabic = ({ text, width, align }: Box, height: number): string => {
    // A hair of room, so rounding never cuts a value that fits exactly.
    const fits = (value: string) => arabicLayout(value, width, align) <= height + 0.01;
    if (fits(text)) return text;
    const letters = Array.from(text);
    const cut = (count: number) => `${letters.slice(0, count).join("").trimEnd()}…`;
    let kept = 0;
    let tooMany = letters.length;
    while (tooMany - kept > 1) {
      const middle = Math.floor((kept + tooMany) / 2);
      if (fits(cut(middle))) kept = middle;
      else tooMany = middle;
    }
    return cut(kept);
  };

  return {
    measure(box: Box): { line: number; text: number } {
      const line = setFont(box.look).currentLineHeight(true);
      const text = isArabic(box.text)
        ? arabicLayout(box.text, box.width, box.align)
        : doc.heightOfString(box.text, { width: box.width });
      return { line, text };
    },
    draw(box: Box, y: number, height: number) {
      // Only a value taller than a whole page is cut short, and then it ends in dots.
      setFont(box.look).fillColor(box.look.color);
      if (isArabic(box.text)) {
        arabicLayout(fitArabic(box, height), box.width, direction ? box.align : "right", { x: box.x, y });
        return;
      }
      doc.text(box.text, box.x, y, { width: box.width, align: box.align, height, ellipsis: true });
    },
  };
}

/** Where each value of a row goes: one column, or as many as it spans. */
function placeCells(cells: PdfTableCell[], columns: PdfTableColumn[], x: number, paddingX: number, look: Look): Box[] {
  let column = 0;
  let left = x;
  return cells.map((cell) => {
    const value = typeof cell === "string" ? { text: cell } : cell;
    const covered = columns.slice(column, column + (value.span ?? 1));
    const width = covered.reduce((sum, part) => sum + part.width, 0);
    const box = {
      text: value.text,
      x: left + paddingX,
      width: width - paddingX * 2,
      align: value.align ?? covered[0]?.align ?? "left",
      look: { ...look, color: value.color ?? look.color, bold: value.bold ?? look.bold },
    };
    column += covered.length;
    left += width;
    return box;
  });
}

/** The height of a row that is `oneLine` high when no value wraps. */
function rowHeightFor(row: Box[], oneLine: number, paddingY: number, texts: Text): number {
  return row
    .filter((box) => box.text)
    .map((box) => texts.measure(box))
    .reduce((height, { line, text }) => Math.max(height, oneLine + (text - line), paddingY + text), oneLine);
}

/**
 * Starts a table where the text has reached and draws its headings. Every row is
 * as tall as its longest value, a row that does not fit goes to a new page with
 * the headings on top, and Arabic values are drawn in the Arabic font. After each
 * row `doc.y` is just below the table.
 */
export function createPdfTable(doc: PDFKit.PDFDocument, options: PdfTableOptions): PdfTable {
  const { columns, fontSize = 8, rowHeight = 14, paddingX = 2, paddingY = 3, color = PDF.ink } = options;
  const { header = {}, stripe, rowLine } = options;
  const { margins, height: pageHeight } = doc.page;
  const { x = margins.left, top = margins.top } = options;
  const bottom = Math.min(options.bottom ?? pageHeight, pageHeight - margins.bottom);
  const width = columns.reduce((sum, column) => sum + column.width, 0);
  const texts = textTools(doc, options);
  let striped = false;

  const line = (y: number, lineColor: string) =>
    doc
      .moveTo(x, y)
      .lineTo(x + width, y)
      .lineWidth(0.5)
      .strokeColor(lineColor)
      .stroke();

  const draw = (row: Box[], height: number, fill: string | undefined, lineColor: string | undefined) => {
    const y = doc.y;
    if (fill) doc.rect(x, y, width, height).fill(fill);
    for (const box of row) if (box.text) texts.draw(box, y + paddingY, height - paddingY);
    doc.x = x;
    doc.y = y + height;
    if (lineColor) line(doc.y, lineColor);
  };

  const headings = placeCells(
    columns.map((column) => column.header),
    columns,
    x,
    paddingX,
    { bold: true, color: header.color ?? color, fontSize: header.fontSize ?? fontSize }
  );
  const headerHeight = rowHeightFor(headings, header.height ?? 15, paddingY, texts);

  const drawHeader = () => {
    draw(headings, headerHeight, header.fill, header.line);
    striped = false;
  };

  const newPage = () => {
    doc.addPage();
    doc.y = top;
  };

  if (doc.y + headerHeight + rowHeight > bottom) newPage();
  drawHeader();

  return {
    row(cells, style = {}) {
      const look = { bold: style.bold, color: style.color ?? color, fontSize: style.fontSize ?? fontSize };
      const row = placeCells(cells, columns, x, paddingX, look);
      const needed = rowHeightFor(row, style.height ?? rowHeight, paddingY, texts);
      const height = Math.min(needed, bottom - top - headerHeight);
      const { gap = 0, keepWithNext = 0 } = style;
      if (doc.y + gap + height + keepWithNext > bottom) {
        newPage();
        drawHeader();
      }
      if (style.line) line(doc.y + gap / 2, style.line);
      const y = doc.y + gap;
      doc.y = y;
      draw(row, height, style.fill ?? (striped ? stripe : undefined), rowLine);
      striped = !style.fill && !striped;
      return { y, height };
    },
  };
}
