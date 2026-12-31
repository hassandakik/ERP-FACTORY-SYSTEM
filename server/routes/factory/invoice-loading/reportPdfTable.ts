import { PDF } from "@shared/reportColors";
import { readFileSync } from "node:fs";
import path from "node:path";
import { brotliDecompressSync } from "node:zlib";
import bidiFactory, { type EmbeddingLevels } from "bidi-js";
import { defined } from "@shared/defined";

const fontDirectory = path.join(process.cwd(), "server", "fonts", "loading-report");
let fontCoverage: { dejavu: RegExp; noto: RegExp } | undefined;
let cjkBytes: Buffer | undefined;
const registeredCjkFonts = new WeakSet<PDFKit.PDFDocument>();
const bidi = bidiFactory();
const bidiControl = /\p{Bidi_Control}/gu;
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const bodyPadding = 4;
const lineHeight = 13;
const navy = PDF.brand;

type Font = "DejaVuSans" | "NotoSansCJK" | "DejaVuSans-Bold";
type Run = { font: Font; rtl: boolean; text: string; width: number };
type Character = {
  index: number;
  end: number;
  level: number;
  font: Font;
  shapingScript: "AL" | "R" | undefined;
  text: string;
};
type Segment = { level: number; font: Font; shapingScript: Character["shapingScript"]; characters: Character[] };
type Line = { runs: Run[]; width: number; rtl: boolean };

function getFontCoverage() {
  if (fontCoverage) return fontCoverage;
  const coverage = JSON.parse(readFileSync(path.join(fontDirectory, "coverage.json"), "utf8")) as {
    dejavu: string;
    noto: string;
  };
  fontCoverage = {
    dejavu: new RegExp(`^${coverage.dejavu}+$`, "u"),
    noto: new RegExp(`^${coverage.noto}+$`, "u"),
  };
  return fontCoverage;
}

function selectFont(doc: PDFKit.PDFDocument, font: Font): PDFKit.PDFDocument {
  if (font === "NotoSansCJK" && !registeredCjkFonts.has(doc)) {
    cjkBytes ??= brotliDecompressSync(readFileSync(path.join(fontDirectory, "NotoSansCJKsc-Regular.otf.br")));
    doc.registerFont(font, cjkBytes);
    registeredCjkFonts.add(doc);
  }
  return doc.font(font);
}

function fontFor(text: string): Font {
  const coverage = getFontCoverage();
  if (coverage.dejavu.test(text)) return "DejaVuSans";
  if (coverage.noto.test(text)) return "NotoSansCJK";
  throw new Error(
    "The loading report contains text that the PDF fonts cannot render. Open the printable report to see the original text."
  );
}

function logicalSegments(characters: Character[]): Segment[] {
  const segments: Segment[] = [];
  for (const [index, character] of characters.entries()) {
    const { font, level, text, shapingScript } = character;
    const previous = segments.at(-1);
    const next = characters[index + 1];
    // Keep neutral spaces between neighboring same-script words in the shaping run.
    const script =
      shapingScript ??
      (/^\s+$/u.test(text) && next?.shapingScript === previous?.shapingScript ? previous?.shapingScript : undefined);
    if (
      previous?.font === font &&
      previous.level === level &&
      previous.shapingScript === script &&
      previous.characters.at(-1)?.end === character.index - 1
    ) {
      previous.characters.push(character);
    } else {
      segments.push({ level, font, shapingScript: script, characters: [character] });
    }
  }
  return segments;
}

function layoutRun(doc: PDFKit.PDFDocument, segment: Segment): Run {
  // PDFKit's shaper positions letters in a logical RTL run. For punctuation-only
  // runs, supply the visual glyph order because those have no RTL shaping script.
  const rtl = segment.shapingScript !== undefined;
  const characters = !rtl && segment.level % 2 === 1 ? segment.characters.slice().reverse() : segment.characters;
  const text = characters.map((character) => character.text).join("");
  return {
    font: segment.font,
    rtl,
    text,
    width: selectFont(doc, segment.font).widthOfString(text, { features: rtl ? [] : undefined }),
  };
}

function layoutLine(
  doc: PDFKit.PDFDocument,
  paragraph: string,
  embedding: EmbeddingLevels,
  characters: Character[]
): Line {
  const segments = logicalSegments(characters);
  const runs = segments.map((segment) => layoutRun(doc, segment));
  const width = runs.reduce((sum, run) => sum + run.width, 0);
  const rtl = embedding.paragraphs[0]?.level === 1;
  if (runs.length <= 1) return { runs, width, rtl };

  const start = characters[0].index;
  const end = defined(characters.at(-1), "last character").end;
  const segmentAt = new Map<number, number>();
  for (const [index, segment] of segments.entries()) {
    for (const character of segment.characters) segmentAt.set(character.index, index);
  }
  // Reorder a wrapped line against the full paragraph's resolved levels. Map
  // back to intact logical shaping runs and never reorder within a grapheme.
  const visualSegments = new Set<number>();
  const order = bidi.getReorderedIndices(paragraph, embedding, start, end);
  for (let i = start; i <= end; i++) {
    const segment = segmentAt.get(order[i]);
    if (segment !== undefined) visualSegments.add(segment);
  }
  return { runs: Array.from(visualSegments, (index) => runs[index]), width, rtl };
}

function measureLine(doc: PDFKit.PDFDocument, characters: Character[]): number {
  return logicalSegments(characters).reduce((width, segment) => width + layoutRun(doc, segment).width, 0);
}

function wrapCell(doc: PDFKit.PDFDocument, text: string, width: number, heading: boolean): Line[] {
  const lines: Line[] = [];
  for (const paragraph of text
    .replace(/\r\n?/g, "\n")
    .replaceAll("\t", "    ")
    .split(/[\n\u2028\u2029]/u)) {
    // Resolve paired brackets and embedding once over the logical paragraph,
    // before wrapping or selecting fonts for individual glyphs.
    const embedding = bidi.getEmbeddingLevels(paragraph);
    const mirrored = bidi.getMirroredCharactersMap(paragraph, embedding.levels);
    let current: Character[] = [];
    let wordStart = 0;
    function wrap() {
      while (current.at(-1)?.text.trim() === "") current.pop();
      lines.push(layoutLine(doc, paragraph, embedding, current));
      current = [];
    }
    for (const word of paragraph.match(/\s+|\S+/gu) ?? []) {
      const glyphs: Character[] = [];
      for (const { segment, index: offset } of graphemes.segment(word)) {
        const index = wordStart + offset;
        const replacement = mirrored.get(index);
        // Explicit bidi controls affect ordering and direction without having a visible glyph.
        const display = (replacement ? replacement + segment.slice(1) : segment).replace(bidiControl, "");
        if (display.length === 0) continue;
        const level = embedding.levels[index];
        const bidiType = bidi.getBidiCharTypeName(display);
        glyphs.push({
          index,
          end: index + segment.length - 1,
          level,
          font: heading ? "DejaVuSans-Bold" : fontFor(display),
          shapingScript: level % 2 === 1 && (bidiType === "AL" || bidiType === "R") ? bidiType : undefined,
          text: display,
        });
      }
      wordStart += word.length;
      if (current.length && measureLine(doc, [...current, ...glyphs]) > width) {
        wrap();
        if (!word.trim()) continue;
      }
      if (measureLine(doc, glyphs) <= width) {
        current.push(...glyphs);
        continue;
      }
      // Long product codes can have no legal word-wrap point.
      for (const glyph of glyphs) {
        if (current.length && measureLine(doc, [...current, glyph]) > width) wrap();
        current.push(glyph);
      }
    }
    wrap();
  }
  return lines;
}

export function registerLoadingReportFonts(doc: PDFKit.PDFDocument) {
  doc.registerFont("DejaVuSans", path.join(fontDirectory, "DejaVuSans.ttf"));
  doc.registerFont("DejaVuSans-Bold", path.join(fontDirectory, "DejaVuSans-Bold.ttf"));
}

export function writeReportTable(
  doc: PDFKit.PDFDocument,
  title: string,
  headings: string[],
  rows: (number | string)[][],
  numericColumns: number[] = []
) {
  doc.moveDown(0.5);
  if (doc.y + 46 > doc.page.height - doc.page.margins.bottom) doc.addPage();
  doc.x = doc.page.margins.left;
  doc.fillColor(navy).font("DejaVuSans-Bold").fontSize(11).text(title);
  doc.moveDown(0.25).fontSize(9);
  const left = doc.page.margins.left;
  const tableWidth = doc.page.width - left - doc.page.margins.right;
  const cellWidth = tableWidth / headings.length;

  for (const [index, row] of [headings, ...rows].entries()) {
    const cells = row.map((value) => wrapCell(doc, String(value), cellWidth - bodyPadding * 2, index === 0));
    const totalLines = Math.max(...cells.map((cell) => cell.length));
    const color = index === 0 ? PDF.brandSoft : index % 2 ? PDF.white : PDF.panel;
    let lineIndex = 0;
    while (lineIndex < totalLines) {
      const bottom = doc.page.height - doc.page.margins.bottom;
      const fullRowHeight = bodyPadding * 2 + totalLines * lineHeight;
      const pageHeight = bottom - doc.page.margins.top;
      if (lineIndex === 0 && fullRowHeight <= pageHeight && doc.y + fullRowHeight > bottom) doc.addPage();
      const availableLines = Math.floor((bottom - doc.y - bodyPadding * 2) / lineHeight);
      if (availableLines <= 0) {
        doc.addPage();
        continue;
      }
      const linesOnPage = Math.min(totalLines - lineIndex, availableLines);
      const height = linesOnPage * lineHeight + bodyPadding * 2;
      const top = doc.y;
      for (const [column, cell] of cells.entries()) {
        const x = left + column * cellWidth;
        doc.rect(x, top, cellWidth, height).lineWidth(0.5).fillAndStroke(color, PDF.line);
        doc.fillColor(PDF.ink);
        cell.slice(lineIndex, lineIndex + linesOnPage).forEach((line, offset) => {
          const y = top + bodyPadding + 9 + offset * lineHeight;
          const alignRight = numericColumns.includes(column) || line.rtl;
          let position = alignRight ? x + cellWidth - bodyPadding - line.width : x + bodyPadding;
          for (const run of line.runs) {
            selectFont(doc, run.font).text(run.text, position, y, {
              lineBreak: false,
              baseline: "alphabetic",
              features: run.rtl ? [] : undefined,
            });
            position += run.width;
          }
        });
      }
      doc.x = left;
      doc.y = top + height;
      lineIndex += linesOnPage;
    }
  }
}
