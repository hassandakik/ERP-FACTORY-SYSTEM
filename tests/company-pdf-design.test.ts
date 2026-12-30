import PDFDocument from "pdfkit";
import { describe, expect, it, vi } from "vitest";
import { PDF, luminance, printedBrandColors } from "@shared/reportColors";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import {
  applyPdfDesign,
  drawCompanyHeading,
  drawCompanyLogo,
  pdfBytes,
  pdfCompanyName,
} from "../server/lib/pdfDocument";

const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

function companyDoc(design: { accentColor?: string; logoDataUrl?: string } = {}, heading = "Kitwe Traders") {
  const doc = new PDFDocument({ margin: 40, size: "A4", compress: false });
  return applyPdfDesign(doc, { heading, appearance: { ...DEFAULT_EXCEL_APPEARANCE_SETTINGS, ...design } });
}

/** The fill colours written to the file, as PDF red-green-blue shares. */
async function fills(doc: PDFKit.PDFDocument): Promise<string[]> {
  const bytes = pdfBytes(doc);
  doc.end();
  return [...(await bytes).toString("latin1").matchAll(/^([\d. ]+) scn$/gm)].map((match) =>
    match[1]
      .split(" ")
      .map((share) => Number(Number(share).toFixed(4)))
      .join(" ")
  );
}

const shares = (hex: string) =>
  [1, 3, 5].map((at) => Number((parseInt(hex.slice(at, at + 2), 16) / 255).toFixed(4))).join(" ");

describe("a PDF made for a company", () => {
  it("draws the brand colours in the company's accent and keeps colours with a meaning", async () => {
    const doc = companyDoc({ accentColor: "#0F766E" });
    doc.rect(0, 0, 10, 10).fill(PDF.brand);
    doc.rect(0, 0, 10, 10).fill(PDF.danger);
    expect(await fills(doc)).toEqual([shares("#0F766E"), shares(PDF.danger)]);
  });

  it("keeps the standard colours for a company that never changed them", async () => {
    const doc = companyDoc();
    doc.rect(0, 0, 10, 10).fill(PDF.brand);
    expect(await fills(doc)).toEqual([shares(PDF.brand)]);
  });

  it("darkens a light accent until white text can be read on it", () => {
    const brand = printedBrandColors("#FACC15").get(PDF.brand) ?? "";
    expect(1.05 / (luminance(brand.slice(1)) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });

  it("prints the company's own logo with its name below", () => {
    const doc = companyDoc({ logoDataUrl: PIXEL });
    const image = vi.spyOn(doc, "image");
    const text = vi.spyOn(doc, "text");
    drawCompanyHeading(doc);
    expect(image).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.any(Number),
      40,
      expect.objectContaining({ fit: expect.any(Array) })
    );
    expect(text).toHaveBeenCalledWith(
      "Kitwe Traders",
      40,
      expect.any(Number),
      expect.objectContaining({ align: "center" })
    );
    expect(doc.y).toBeGreaterThan(130);
  });

  it("prints an Arabic company name", () => {
    const doc = companyDoc({}, "شركة النور");
    const before = doc.y;
    drawCompanyHeading(doc);
    expect(doc.y).toBeGreaterThan(before + 100);
  });

  it("uses the system logo and no name for a document without a company", () => {
    const doc = new PDFDocument({ margin: 40, size: "A4" });
    const image = vi.spyOn(doc, "image");
    expect(pdfCompanyName(doc)).toBe("");
    expect(drawCompanyLogo(doc)).toBe(true);
    expect(image).toHaveBeenCalledWith(expect.stringContaining("hmd-logo.png"), expect.any(Number), 40, { width: 220 });
  });
});
