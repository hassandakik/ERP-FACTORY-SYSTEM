import fs from "fs";
import PDFDocument from "pdfkit";
import { PassThrough } from "stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  containsArabic,
  createArabicLayout,
  drawCompanyLogo,
  pdfBytes,
  registerArabicFont,
  streamPdf,
} from "../server/lib/pdfDocument";

afterEach(() => vi.restoreAllMocks());

describe("shared PDF helpers", () => {
  it("returns the finished file", async () => {
    const doc = new PDFDocument();
    const bytes = pdfBytes(doc);
    doc.text("Report").end();
    const file = (await bytes).toString("latin1");
    expect(file.startsWith("%PDF-")).toBe(true);
    expect(file.trimEnd().endsWith("%%EOF")).toBe(true);
  });

  it("passes on a failure while the file is made", async () => {
    const doc = new PDFDocument();
    const bytes = pdfBytes(doc);
    doc.emit("error", new Error("broken"));
    await expect(bytes).rejects.toThrow("broken");
  });

  it("sends the file as a download, with an Arabic name", async () => {
    const headers = new Map<string, unknown>();
    const res = Object.assign(new PassThrough(), {
      setHeader: (name: string, value: unknown) => headers.set(name, value),
    });
    const doc = new PDFDocument();
    streamPdf(res, doc, "كشف.pdf");
    doc.end();
    const chunks: Buffer[] = [];
    for await (const chunk of res) chunks.push(chunk);
    expect(Buffer.concat(chunks).subarray(0, 5).toString()).toBe("%PDF-");
    expect(headers.get("Content-Type")).toBe("application/pdf");
    expect(headers.get("Content-Disposition")).toContain("filename*=UTF-8''%D9%83%D8%B4%D9%81.pdf");
  });

  it("centres the logo, and carries on without it", () => {
    const doc = new PDFDocument({ size: "A4" });
    const image = vi.spyOn(doc, "image");
    expect(drawCompanyLogo(doc, { y: 20 })).toBe(true);
    expect(image).toHaveBeenLastCalledWith(expect.stringContaining("hmd-logo.png"), (doc.page.width - 220) / 2, 20, {
      width: 220,
    });
    // The text that follows starts below the logo, not on top of it.
    expect(doc.y).toBeCloseTo(125.6);
    image.mockImplementation(() => {
      throw new Error("unreadable");
    });
    expect(drawCompanyLogo(doc)).toBe(false);
    vi.spyOn(fs, "existsSync").mockReturnValue(false);
    expect(drawCompanyLogo(doc)).toBe(false);
    expect(registerArabicFont(doc)).toBe(false);
  });

  /** Each piece drawn, from left to right on each line. */
  function drawn(text: string, width = 400, align = "right") {
    const doc = new PDFDocument();
    expect(registerArabicFont(doc)).toBe(true);
    const calls = vi.spyOn(doc, "text");
    const layout = createArabicLayout(doc);
    const height = layout(text, width, align, { x: 50, y: 100 });
    expect(layout(text, width, align)).toBe(height);
    const pieces = calls.mock.calls.map((call: unknown[]) => ({
      text: String(call[0]),
      x: Number(call[1]),
      y: Number(call[2]),
    }));
    return { height, pieces: pieces.filter((piece) => piece.text.trim()).sort((a, b) => a.y - b.y || a.x - b.x) };
  }

  it("passes Arabic words on as typed, with the first word on the right", () => {
    expect([containsArabic("محمد"), containsArabic("Ali 12")]).toEqual([true, false]);
    const { pieces } = drawn("محمد علي");
    expect(pieces.map((piece) => piece.text)).toEqual(["علي", "محمد"]);
    expect(pieces[1].x).toBeLessThan(450);
  });

  it("follows the direction of the first letter in mixed text", () => {
    expect(drawn("Paid محمد", 400, "left").pieces.map((piece) => piece.text.trim())).toEqual(["Paid", "محمد"]);
    expect(drawn("محمد Paid").pieces.map((piece) => piece.text.trim())).toEqual(["Paid", "محمد"]);
  });

  it("wraps long text from the first word down", () => {
    const one = drawn("محمد").height;
    const { height, pieces } = drawn("محمد علي", 25);
    expect(height).toBe(one * 2);
    expect(pieces.map((piece) => piece.text)).toEqual(["محمد", "علي"]);
  });
});
