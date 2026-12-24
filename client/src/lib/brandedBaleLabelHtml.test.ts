import { describe, expect, it } from "vitest";
import { getPriorityScanLetter, getPriorityScanLetterInk, PRIORITY_SCAN_COLORS } from "@shared/priorityScanColors";
import { generateBrandedBaleLabelHtml } from "./brandedBaleLabelHtml";
import type { LabelData } from "./labelHtmlHelpers";

const label: LabelData = {
  referenceNumber: "REF/001 A",
  articleCode: "H&M11024",
  productName: "LADIES SWEATER",
  pieces: 1,
  approxWeightKg: "45.5",
  defaultLogo: "H&M",
};
const branding = { category: "Purple", colorHex: "#5B21B6", artworkUrl: "/labels/custom.jpg" };
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");

describe("branded bale label design", () => {
  it("uses a full-height separate logo panel and the original sticker dimensions", () => {
    const html = generateBrandedBaleLabelHtml(label, branding);
    const doc = parse(html);
    expect(html).toContain("@page { size: 3in 1.97in; margin:0; }");
    expect(html).toContain("grid-template-columns:25.6% minmax(0,1fr)");
    expect(html).toContain(".brand-panel {height:100%");
    expect(doc.querySelector(".branded-label > .brand-panel")?.getAttribute("style")).toContain("#5B21B6");
    expect(doc.querySelector(".brand-panel .brand-artwork")?.getAttribute("src")).toBe("/labels/custom.jpg");
    // The panel shows the artwork only; the brand name is not printed as a caption.
    expect(doc.querySelector(".brand-panel")?.textContent).toBe("");
    expect(doc.querySelector(".product-name")?.textContent).toBe(label.productName);
    expect(doc.querySelector(".article-code")?.textContent).toBe(label.articleCode);
    expect(doc.querySelector(".weight")?.textContent).toBe("45.5 KG");
    expect(doc.querySelector(".reference-number")?.textContent).toBe(label.referenceNumber);
    expect(doc.querySelector(".barcode-img")?.getAttribute("src")).toBe("/api/barcode/REF%2F001%20A");
  });

  it("expands valid three-digit custom hex colors and never prints the category or pieces", () => {
    const doc = parse(
      generateBrandedBaleLabelHtml(label, { ...branding, colorHex: "#A0C", category: "SPECIAL CATEGORY" })
    );
    expect(doc.querySelector(".brand-panel")?.getAttribute("style")).toContain("#AA00CC");
    expect(doc.body.textContent).not.toContain("SPECIAL CATEGORY");
    expect(doc.body.textContent).not.toContain("PIECES");
  });

  it("draws a white panel when the brand has no color", () => {
    const doc = parse(generateBrandedBaleLabelHtml(label, { category: "" }));
    expect(doc.querySelector(".brand-panel")?.getAttribute("style")).toContain("#FFFFFF");
  });

  it("does not synthesize a wordmark when artwork is missing", () => {
    const doc = parse(generateBrandedBaleLabelHtml(label, { category: "", colorHex: "#FFFFFF" }));
    expect(doc.querySelector(".brand-panel")?.textContent).toBe("");
    expect(doc.querySelector(".brand-artwork")).toBeNull();
    expect(doc.querySelector(".article-code")?.textContent).toBe("H&M11024");
  });

  it.each(PRIORITY_SCAN_COLORS)("preserves the fixed %s priority letter independently of branding", (color) => {
    const input = { ...label, priorityColor: color };
    const sticker = parse(generateBrandedBaleLabelHtml(input, branding));
    const paper = parse(generateBrandedBaleLabelHtml(input, branding, "paper"));
    expect(sticker.querySelector(".sticker-priority")?.textContent).toBe(getPriorityScanLetter(color));
    expect(sticker.querySelector("[data-priority-color]")).toBeNull();
    expect(paper.querySelector(".paper-priority")?.getAttribute("data-priority-color")).toBe(color.toLowerCase());
    expect(paper.querySelector(".priority-color-box-letter")?.getAttribute("style")).toContain(
      getPriorityScanLetterInk(color)
    );
    expect(paper.querySelector("[data-priority-letter]")?.textContent).toBe(getPriorityScanLetter(color));
    expect(paper.querySelector(".brand-panel")?.getAttribute("style")).toBe(
      sticker.querySelector(".brand-panel")?.getAttribute("style")
    );
    expect(input.priorityColor).toBe(color);
  });

  it("retains historical paper colors, rejects invalid priority values, and escapes label text and attributes", () => {
    const historical = { ...label, priorityColor: "Blue" };
    expect(
      parse(generateBrandedBaleLabelHtml(historical, branding, "paper"))
        .querySelector(".paper-priority")
        ?.getAttribute("data-priority-color")
    ).toBe("#2563eb");
    expect(parse(generateBrandedBaleLabelHtml(historical, branding)).querySelector(".priority-mark")).toBeNull();
    expect(() => generateBrandedBaleLabelHtml({ ...label, priorityColor: "bad;color" }, branding)).toThrow(
      "Unrecognized Priority Scan"
    );
    const escaped = parse(
      generateBrandedBaleLabelHtml(
        { ...label, productName: "<script>alert(1)</script>" },
        {
          category: "A & B",
          colorHex: "red;position:fixed",
          artworkUrl: '/labels/test.jpg" onerror="alert(1)',
        }
      )
    );
    expect(escaped.querySelector("script,[onerror]")).toBeNull();
    expect(escaped.querySelector(".product-name")?.textContent).toBe("<script>alert(1)</script>");
    expect(escaped.querySelector(".brand-panel")?.getAttribute("style")).toContain("#FFFFFF");
  });
});
