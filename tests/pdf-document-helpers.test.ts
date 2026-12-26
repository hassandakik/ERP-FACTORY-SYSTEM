import fs from "fs";
import PDFDocument from "pdfkit";
import { PassThrough } from "stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  containsArabic,
  drawCompanyLogo,
  pdfBytes,
  registerArabicFont,
  shapeArabic,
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
    image.mockImplementation(() => {
      throw new Error("unreadable");
    });
    expect(drawCompanyLogo(doc)).toBe(false);
    vi.spyOn(fs, "existsSync").mockReturnValue(false);
    expect(drawCompanyLogo(doc)).toBe(false);
    expect(registerArabicFont(doc)).toBe(false);
  });

  it("shapes Arabic text and leaves other text alone", () => {
    expect(registerArabicFont(new PDFDocument())).toBe(true);
    expect([containsArabic("محمد"), containsArabic("Ali 12")]).toEqual([true, false]);
    expect(shapeArabic("محمد")).not.toBe("محمد");
    expect(shapeArabic("")).toBe("");
  });
});
