/**
 * The shared PDF table (server/lib/pdfTable.ts): headings on every page, rows
 * that grow with their longest value, totals and group headings that stay with
 * their rows, striping, and Arabic values. pdfkit renders for real; what it is
 * asked to draw is recorded.
 */
import PDFDocument from "pdfkit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPdfTable, type PdfTableOptions } from "../server/lib/pdfTable";

afterEach(() => vi.restoreAllMocks());

const columns: PdfTableOptions["columns"] = [
  { header: "Name", width: 100 },
  { header: "Amount", width: 60, align: "right" },
];

type Drawn = { text: string; x: number; y: number; page: number; font: string; options: Record<string, unknown> };

function start(options: Partial<PdfTableOptions> = {}) {
  const doc = new PDFDocument({ size: "A4", margin: 40 });
  const texts: Drawn[] = [];
  const fills: { y: number; height: number; color: string }[] = [];
  let page = 1;
  let font = "";
  doc.on("pageAdded", () => (page += 1));
  const { text, rect, font: setFont } = doc;
  vi.spyOn(doc, "font").mockImplementation((...args: unknown[]) => {
    font = String(args[0]);
    return Reflect.apply(setFont, doc, args);
  });
  vi.spyOn(doc, "text").mockImplementation((...args: unknown[]) => {
    const [value, x, y, given] = args;
    texts.push({ text: String(value), x: Number(x), y: Number(y), page, font, options: Object(given) });
    return Reflect.apply(text, doc, args);
  });
  vi.spyOn(doc, "rect").mockImplementation((x, y, width, height) => {
    const { fill } = doc;
    vi.spyOn(doc, "fill").mockImplementationOnce((...args: unknown[]) => {
      fills.push({ y, height, color: String(args[0]) });
      return Reflect.apply(fill, doc, args);
    });
    return Reflect.apply(rect, doc, [x, y, width, height]);
  });
  const table = createPdfTable(doc, { columns, ...options, header: { height: 20, ...options.header } });
  const find = (value: string) => texts.filter((drawn) => drawn.text === value);
  return { doc, table, texts, fills, find, pages: () => page };
}

describe("shared PDF table", () => {
  it("draws the headings, then each value under its own heading", () => {
    const { doc, table, find } = start({ rowHeight: 15, x: 50, header: { fill: "#1F3864", color: "#ffffff" } });
    const { y, height } = table.row(["Ali", "12.00"]);
    expect(y).toBe(60);
    expect(height).toBeCloseTo(15);
    expect([find("Name")[0].x, find("Ali")[0].x]).toEqual([52, 52]);
    expect(find("12.00")[0]).toMatchObject({ x: 152, y: 63, options: { width: 56, align: "right" } });
    expect(doc.x).toBe(50);
    expect(doc.y).toBeCloseTo(75);
  });

  it("repeats the headings on each page and keeps every row inside it", () => {
    const { doc, table, texts, find, pages } = start({ bottom: 700 });
    for (let i = 0; i < 100; i++) table.row([`Worker ${i}`, "1"]);
    expect(pages()).toBe(3);
    expect(find("Name").map(({ page, y }) => [page, y])).toEqual([
      [1, 43],
      [2, 43],
      [3, 43],
    ]);
    expect(texts.filter(({ text }) => text.startsWith("Worker"))).toHaveLength(100);
    expect(Math.max(...texts.map(({ y }) => y))).toBeLessThan(700);
    expect(doc.y).toBeLessThan(700);
  });

  it("makes a row as tall as its longest value, so the next row starts below it", () => {
    const { table } = start();
    const long = table.row(["A worker with a name that needs several lines to print on paper", "1"]);
    expect(long.height).toBeGreaterThan(24);
    expect(table.row(["Next", "2"]).y).toBe(long.y + long.height);
  });

  it("cuts a value taller than a page instead of losing the rows after it", () => {
    const { table, pages, find } = start();
    table.row(["word ".repeat(3000), "1"]);
    table.row(["Next", "2"]);
    expect(pages()).toBe(2);
    expect(find("Next")[0]).toMatchObject({ page: 2, y: 63 });
  });

  it("moves the whole table to a new page when only its headings would fit", () => {
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    doc.y = 785;
    createPdfTable(doc, { columns, header: { height: 20 } });
    expect(doc.y).toBe(60);
    expect(doc.bufferedPageRange().count).toBe(1);
  });

  it("keeps a heading with the row after it, and a line with its total", () => {
    const { doc, table, find } = start();
    doc.y = 775;
    table.row(["Group", ""], { keepWithNext: 14 });
    expect(find("Group")[0].page).toBe(2);
    doc.y = 780;
    const moveTo = vi.spyOn(doc, "moveTo");
    expect(table.row(["TOTAL", "9"], { gap: 10, line: "#888888" }).y).toBe(70);
    expect(moveTo).toHaveBeenLastCalledWith(40, 65);
  });

  it("stripes every second row, and starts again after a coloured row", () => {
    const { table, fills } = start({ rowHeight: 20, stripe: "#eeeeee" });
    table.row(["a", ""]);
    table.row(["b", ""]);
    table.row(["c", ""]);
    table.row(["Group", ""], { fill: "#123456" });
    table.row(["d", ""]);
    table.row(["e", ""]);
    expect(fills.map(({ color, y }) => [color, y])).toEqual([
      ["#eeeeee", 80],
      ["#123456", 120],
      ["#eeeeee", 160],
    ]);
  });

  it("gives one value its own colour, weight or width", () => {
    const { doc, table, find } = start({ rowLine: "#dddddd" });
    const fillColor = vi.spyOn(doc, "fillColor");
    const moveTo = vi.spyOn(doc, "moveTo");
    table.row([{ text: "A company name across the table", span: 2, bold: true, color: "#ff0000" }]);
    expect(find("A company name across the table")[0]).toMatchObject({
      font: "Helvetica-Bold",
      options: { width: 156 },
    });
    expect(fillColor).toHaveBeenCalledWith("#ff0000");
    expect(moveTo).toHaveBeenLastCalledWith(40, doc.y);
  });

  it("draws an Arabic name in the Arabic font on the right, and wraps it", () => {
    const { table, texts } = start();
    const one = table.row(["محمد علي", "1"]);
    const arabic = texts.filter(({ font }) => font === "Arabic");
    expect(arabic.map(({ text }) => text.trim()).filter(Boolean)).toEqual(["علي", "محمد"]);
    expect(Math.min(...arabic.map(({ x }) => x))).toBeGreaterThan(60);
    expect(table.row(["محمد علي حسن عبد الرحمن محمد علي حسن", "1"]).height).toBeGreaterThan(one.height + 10);
  });

  it("cuts an Arabic value taller than a page at the bottom of the table, ending in dots", () => {
    const { table, texts, pages, find } = start();
    table.row(["محمد علي ".repeat(800), "1"]);
    const arabic = texts.filter(({ font }) => font === "Arabic");
    const bottom = 841.89 - 40;
    expect(Math.max(...arabic.map(({ y }) => y))).toBeGreaterThan(bottom - 40);
    expect(Math.max(...arabic.map(({ y }) => y))).toBeLessThan(bottom - 8);
    expect(arabic.filter(({ text }) => text.includes("…"))).toHaveLength(1);
    table.row(["Next", "2"]);
    expect(pages()).toBe(2);
    expect(find("Next")[0].page).toBe(2);
  });

  it("follows the column in a report that has a direction", () => {
    const { table, texts } = start({ direction: "ltr" });
    table.row(["محمد", "1"]);
    expect(texts.find(({ font }) => font === "Arabic")?.x).toBe(42);
  });
});
