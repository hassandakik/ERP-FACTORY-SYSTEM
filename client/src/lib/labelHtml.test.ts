import { beforeEach, describe, expect, it } from "vitest";
import { getPriorityScanLetter, getPriorityScanLetterInk, PRIORITY_SCAN_COLORS } from "@shared/priorityScanColors";
import { allHaveGermanGoodsBaleBanners, needsFactoryBaleBannerPicker, withGermanGoodsBaleBrand } from "./germanGoodsBaleLabels";
import {
  A4_DESIGN_OPTIONS, formatLabelNum, generateA5LabelsHtml, generateCombinedLabelsHtml, generateStickerLabelsHtml,
  renderLegacyPriorityLogo, renderPriorityColorBox, resolvePriorityLabelColor, setBannerTimestamps,
  validatePriorityLabelColor, type LabelData,
} from "./labelHtml";
import { NO_LABEL_BRANDING, requiresColorLabelPrinting } from "./labelPrintBranding";
import { setLabelBannerCompanyScope } from "./labelBannerCompanyState";

function label(overrides: Partial<LabelData> = {}): LabelData {
  return {
    referenceNumber: "REF-001", articleCode: "ART-100", pieces: 12,
    approxWeightKg: "45.5", productName: "Rice 5kg", ...overrides,
  };
}
const paper = [generateCombinedLabelsHtml, generateA5LabelsHtml];
const printers = [...paper, generateStickerLabelsHtml];
const parse = (markup: string) => new DOMParser().parseFromString(markup, "text/html");

beforeEach(() => {
  setLabelBannerCompanyScope(null, 0, false);
  setBannerTimestamps({});
});

describe("label numbers", () => {
  it("preserves integers, fractions and nonnumeric text", () => {
    expect(formatLabelNum(12)).toBe("12");
    expect(formatLabelNum("40.000")).toBe("40");
    expect(formatLabelNum("45.5")).toBe("45.5");
    expect(formatLabelNum(45.6789)).toBe("45.679");
    expect(formatLabelNum("N/A")).toBe("N/A");
  });
});

describe("shared production label documents", () => {
  it.each([
    ["A4", generateCombinedLabelsHtml, ".a4-page", 1, "210mm 297mm"],
    ["A5", generateA5LabelsHtml, ".a5-page", 2, "148mm 210mm"],
    ["sticker", generateStickerLabelsHtml, ".sticker-page", 1, "3in 1.97in"],
  ] as const)("prints the correct physical %s page count and required bale fields", (_format, print, page, count, size) => {
    const html = print([label(), label({ referenceNumber: "REF-002" })]);
    const doc = parse(html);
    expect(html).toContain("@page { size: " + size);
    expect(doc.querySelectorAll(page)).toHaveLength(2 * count);
    expect(doc.querySelectorAll(".barcode-img")).toHaveLength(2);
    expect(Array.from(doc.querySelectorAll(".reference-number"), (node) => node.textContent)).toEqual(["REF-001", "REF-002"]);
    expect(doc.querySelector(".article-code")?.textContent).toBe("ART-100");
    expect(doc.querySelector(".pieces")).toBeNull();
    expect(doc.body.textContent).not.toContain("PIECES:");
    expect(doc.querySelector(".brand-category")).toBeNull();
    expect(doc.querySelector(".weight")?.textContent).toBe("45.5 KG");
    expect(doc.querySelector(".product-name")?.textContent).toBe("Rice 5kg");
    expect(doc.querySelector(".branded-label > .brand-panel")).not.toBeNull();
  });

  it("repeats only qualifying sticker pages, preserving batch order, barcode and priority design", () => {
    const labels = [
      label({ stickerCopies: 2, designColor: "purple", priorityColor: PRIORITY_SCAN_COLORS[0] }),
      label({ referenceNumber: "REF-002", stickerCopies: 1 }),
      label({ referenceNumber: "REF-003" }),
      label({ referenceNumber: "REF-004", stickerCopies: 2 }),
    ];
    const stickerDoc = parse(generateStickerLabelsHtml(labels));
    const stickers = Array.from(stickerDoc.querySelectorAll(".sticker-page"));
    expect(stickers.map((page) => page.querySelector(".reference-number")?.textContent)).toEqual([
      "REF-001", "REF-001", "REF-002", "REF-003", "REF-004", "REF-004",
    ]);
    expect(stickers[0].isEqualNode(stickers[1])).toBe(true);
    expect(stickers[4].isEqualNode(stickers[5])).toBe(true);
    expect(stickerDoc.querySelectorAll("[data-print-barcode]")).toHaveLength(6);
    const a4 = parse(generateCombinedLabelsHtml(labels));
    const a5 = parse(generateA5LabelsHtml(labels));
    expect(a4.querySelectorAll(".a4-page")).toHaveLength(4);
    expect(a5.querySelectorAll(".a5-page")).toHaveLength(8);
    expect(a4.querySelectorAll("[data-print-barcode]")).toHaveLength(4);
    expect(a5.querySelectorAll("[data-print-barcode]")).toHaveLength(4);
  });

  it("retains name-only paper sections, the A5 preprinted gap, and uncut logo artwork", () => {
    const a4 = generateCombinedLabelsHtml([label({ designColor: "purple" })]);
    const a5 = generateA5LabelsHtml([label({ designColor: "purple" })]);
    expect(parse(a4).querySelector(".a4-top-half .a4-detail-row > .a4-sticker-detail .barcode-img")).not.toBeNull();
    expect(parse(a4).querySelectorAll(".a4-page .barcode-img")).toHaveLength(1);
    expect(parse(a4).querySelectorAll(".a4-logo-block .brand-artwork")).toHaveLength(2);
    expect(parse(a4).querySelector(".a4-sticker-detail .brand-artwork")).toBeNull();
    expect(parse(a4).querySelector(".a4-bottom-half .name-only-text")?.textContent).toBe("Rice 5kg");
    expect(parse(a4).querySelector(".a4-bottom-half .barcode-img")).toBeNull();
    expect(parse(a5).querySelector(".a5-page1 .barcode-img")).not.toBeNull();
    expect(parse(a5).querySelector(".a5-page2 .name-only-text")?.textContent).toBe("Rice 5kg");
    expect(parse(a5).querySelector(".a5-page2 .barcode-img")).toBeNull();
    expect(a4).toContain("padding:5mm;grid-template-rows:minmax(0,1fr) 50mm;");
    expect(a4).toContain(".a4-top-half {padding-bottom:3mm;}");
    expect(a4).toContain(".a4-page {display:grid;grid-template-rows:minmax(0,1fr) minmax(0,1fr);}");
    expect(a4).toContain(".a4-name-block .label-details {padding-top:6cqw;}");
    expect(a5).toContain("padding:82mm 5mm 5mm;");
    expect(a5).toContain("padding:10mm 5mm 5mm;");
    expect(a4).toContain("object-fit:contain");
    expect(a4).toContain("grid-template-columns:25.6% minmax(0,1fr)");
    expect(parse(a4).querySelectorAll(".brand-artwork")).toHaveLength(2);
    expect(parse(a5).querySelectorAll(".brand-artwork")).toHaveLength(2);
  });

  it("does not duplicate the REF prefix, and leaves the encoded scan identity unchanged", () => {
    for (const print of printers) {
      const doc = parse(print([label({ referenceNumber: "REF315086" }), label({ referenceNumber: "00084721" })]));
      expect(Array.from(doc.querySelectorAll(".reference"), (node) => node.textContent)).toEqual(["REF315086", "REF 00084721"]);
      expect(doc.querySelector(".barcode-img")?.getAttribute("src")).toBe("/api/barcode/REF315086");
    }
  });

  it("preserves encoded and prefetched reference barcodes on all three formats", () => {
    for (const print of printers) {
      const html = print([label({ referenceNumber: "REF/001 A" })]);
      expect(parse(html).querySelector(".barcode-img")?.getAttribute("src")).toBe("/api/barcode/REF%2F001%20A");
      expect(parse(html).querySelector(".reference-number")?.textContent).toBe("REF/001 A");
      const prefetched = print([label({ barcodeDataUrl: "data:image/png;base64,AAA" })]);
      expect(prefetched).toContain("data:image/png;base64,AAA");
      expect(prefetched).not.toContain("/api/barcode/REF-001");
    }
  });

  it("honors each product's own choice, batch default, uploaded customer logo and explicit blank", () => {
    const [first, second] = A4_DESIGN_OPTIONS;
    for (const print of printers) {
      const mixed = parse(print([label({ designColor: second.value }), label({ referenceNumber: "R2" })], first.value));
      const cards = Array.from(mixed.querySelectorAll(".print-page")).filter((page) => page.querySelector(".barcode-img"));
      expect(cards[0]?.querySelector(".brand-artwork")?.getAttribute("src")).toContain("/labels/hmd-" + second.value + ".jpg");
      expect(cards[1]?.querySelector(".brand-artwork")?.getAttribute("src")).toContain("/labels/hmd-" + first.value + ".jpg");
      const customer = parse(print([label({ customerLogoUrl: "/customer/logo.png", designColor: first.value })], second.value));
      expect(customer.querySelector(".brand-artwork")?.getAttribute("src")).toBe("/customer/logo.png");
      const blank = parse(print([label({ designColor: first.value, priorityColor: PRIORITY_SCAN_COLORS[0] })], NO_LABEL_BRANDING));
      expect(blank.querySelector(".brand-artwork")).toBeNull();
      expect(blank.querySelector(".brand-panel")?.textContent).toBe("");
      expect(blank.querySelector("[data-priority-letter]")?.textContent).toBe(getPriorityScanLetter(PRIORITY_SCAN_COLORS[0]));
    }
  });

  it("keeps an empty batch printable without any physical pages", () => {
    for (const print of printers) {
      expect(parse(print([])).querySelectorAll(".print-page")).toHaveLength(0);
    }
  });

  it("uses configured company-scoped custom names, hex colors and artwork", () => {
    try {
      setLabelBannerCompanyScope(17, 1, false);
      setBannerTimestamps({ custom: 100 }, [], [{ value: "custom", label: "Mustard", color: "#B07A13" }]);
      for (const print of printers) {
        const doc = parse(print([label({ designColor: "custom" })]));
        expect(doc.querySelector(".brand-panel")?.getAttribute("style")).toContain("#B07A13");
        expect(doc.querySelector(".brand-category")).toBeNull();
        expect(doc.body.textContent).not.toContain("Mustard");
        expect(doc.querySelector(".brand-artwork")?.getAttribute("src")).toContain("t=100&banner=v3&c=17");
      }
      setLabelBannerCompanyScope(18, 2, false);
      const doc = parse(generateStickerLabelsHtml([label({ designColor: "custom" })]));
      expect(doc.querySelector(".brand-artwork")).toBeNull();
      expect(doc.querySelector(".brand-panel")?.textContent).toBe("");
      expect(doc.querySelector(".brand-panel")?.getAttribute("style")).not.toContain("#B07A13");
    } finally {
      setLabelBannerCompanyScope(null, 3, false);
      setBannerTimestamps({});
    }
  });
});

describe("Priority Scan remains independent of artwork", () => {
  it.each(PRIORITY_SCAN_COLORS)("prints the exact priority color and fixed letter for %s on paper and black letter on sticker", (color) => {
    const input = label({ referenceNumber: "REF/001 A", designColor: "purple", priorityColor: color });
    for (const print of paper) {
      const html = print([input]);
      const doc = parse(html);
      const box = doc.querySelector<HTMLElement>(".priority-color-box");
      const letter = box?.querySelector<HTMLElement>(".priority-color-box-letter");
      expect(box?.dataset.priorityColor).toBe(color.toLowerCase());
      expect(box?.style.getPropertyPriority("background-color")).toBe("important");
      expect(box?.style.getPropertyValue("print-color-adjust")).toBe("exact");
      expect(letter?.textContent).toBe(getPriorityScanLetter(color));
      expect(letter?.style.getPropertyPriority("color")).toBe("important");
      expect(letter?.getAttribute("style")).toContain(getPriorityScanLetterInk(color));
      expect(doc.querySelector(".brand-panel [data-priority-color]")).toBeNull();
      expect(doc.querySelector(".barcode-img")?.getAttribute("src")).toBe("/api/barcode/REF%2F001%20A");
    }
    const sticker = generateStickerLabelsHtml([input]);
    const doc = parse(sticker);
    expect(doc.querySelector("[data-priority-color]")).toBeNull();
    expect(doc.querySelector(".sticker-priority-letter")?.textContent).toBe(getPriorityScanLetter(color));
    expect(doc.querySelector(".brand-panel .sticker-priority-letter")).toBeNull();
    expect(sticker).toContain("width:9mm;height:10mm");
    expect(sticker).toContain("font:900 24pt/1 Arial");
    expect(sticker).toContain("color:#000 !important");
    expect(input.priorityColor).toBe(color);
  });

  it.each([
    [generateCombinedLabelsHtml, "25mm", "14mm", "30pt"],
    [generateA5LabelsHtml, "22mm", "12mm", "25pt"],
  ] as const)("retains the original physical paper priority box/letter dimensions", (print, width, height, font) => {
    const html = print([label({ priorityColor: "#39FF14" })]);
    expect(html).toContain(".priority-color-box { width: " + width + "; height: " + height + "; border-radius: 2mm;");
    expect(html).toContain("font: 900 " + font + "/1 Arial");
  });

  it("preserves legacy saved swatches on paper without assigning a new sticker letter or forced HMD/H&M", () => {
    for (const color of ["#dc2626", "Blue", "Navy"]) {
      const input = label({ priorityColor: color, defaultLogo: "H&M" });
      for (const print of paper) {
        const doc = parse(print([input]));
        const box = doc.querySelector<HTMLElement>(".priority-color-box");
        expect(box?.dataset.priorityColor).toBe(resolvePriorityLabelColor(color));
        expect(box?.textContent).toBe("");
        expect(doc.querySelector(".brand-panel")?.textContent).toBe("");
      }
      const normal = generateStickerLabelsHtml([label({ defaultLogo: "H&M" })]);
      expect(generateStickerLabelsHtml([input])).toBe(normal);
    }
    expect(renderLegacyPriorityLogo({ referenceNumber: "R1" })).toBe("");
    expect(renderPriorityColorBox({ referenceNumber: "R1" })).toBe("");
    expect(renderLegacyPriorityLogo({ referenceNumber: "R1", priorityColor: "Blue" })).toContain('data-priority-color="#2563eb"');
    expect(() => renderLegacyPriorityLogo({ referenceNumber: "R1", priorityColor: "url(x)" })).toThrow("Unrecognized Priority Scan");
  });

  it("does not carry one bale's priority into another, and rejects invalid saved colors", () => {
    const items = [label({ priorityColor: "#dc2626" }), label({ referenceNumber: "NORMAL" }), label({ priorityColor: "#39FF14" })];
    for (const print of printers) {
      const doc = parse(print(items));
      const normal = Array.from(doc.querySelectorAll(".reference-number")).find((node) => node.textContent === "NORMAL");
      expect(normal?.closest(".branded-label")?.querySelector(".priority-mark")).toBeNull();
      expect(doc.querySelectorAll(".priority-mark")).toHaveLength(print === generateStickerLabelsHtml ? 1 : 2);
      expect(() => print([label({ priorityColor: "red; position:absolute" })])).toThrow("Unrecognized Priority Scan");
      const escaped = print([label({ productName: "PANT <img src=x onerror=alert(1)>" })]);
      expect(escaped).toContain("&lt;img src=x onerror=alert(1)&gt;");
      expect(parse(escaped).querySelector("[onerror]")).toBeNull();
    }
    expect(resolvePriorityLabelColor("#DC2626")).toBe("#dc2626");
    expect(resolvePriorityLabelColor("#abc")).toBe("#aabbcc");
    expect(resolvePriorityLabelColor("Lime")).toBe("#00ff00");
    expect(resolvePriorityLabelColor("Green")).toBe("#16a34a");
    expect(resolvePriorityLabelColor("rgb(0,0,0);position:absolute")).toBeNull();
    expect(validatePriorityLabelColor(label())).toBeNull();
  });
});

describe("German Goods automatic color and Zebra routing", () => {
  it("offers the picker only for unmatched A4 labels with no explicit product or batch design", () => {
    const automatic = withGermanGoodsBaleBrand([label({ articleCode: "H&M11003" })], "German Goods");
    const mixed = [...automatic, label()];
    expect(needsFactoryBaleBannerPicker("A4", undefined, automatic)).toBe(false);
    expect(needsFactoryBaleBannerPicker("A4", undefined, mixed)).toBe(true);
    expect(needsFactoryBaleBannerPicker("A4", "gold", mixed)).toBe(false);
    expect(needsFactoryBaleBannerPicker("A5", undefined, mixed)).toBe(false);
    expect(needsFactoryBaleBannerPicker("A4", undefined, [])).toBe(true);
    expect(needsFactoryBaleBannerPicker("A4", undefined, [label({ designColor: "gold" })])).toBe(false);
  });

  it.each([["H&M10014", "white"], ["H&M11014", "purple"], ["H&M1204", "green"], ["H&M1304", "gold"]])(
    "uses %s's correct %s artwork on all paper and sticker outputs without forced branding",
    (articleCode, slug) => {
      const entries = withGermanGoodsBaleBrand([label({ articleCode, designColor: "red" })], "German Goods");
      for (const print of printers) {
        const doc = parse(print(entries, "purple"));
        expect(doc.querySelector(".brand-artwork")?.getAttribute("src")).toContain("/labels/hmd-" + slug + ".jpg");
        expect(doc.querySelector(".article-code")?.textContent).toBe(articleCode);
        expect(doc.querySelector(".brand-panel")?.textContent).not.toContain("H&M");
      }
      expect(allHaveGermanGoodsBaleBanners(entries)).toBe(true);
      expect(requiresColorLabelPrinting(entries)).toBe(true);
    }
  );

  it("keeps unmatched and non-German Goods cream codes out of the company-specific mapping", () => {
    const cream = label({ articleCode: "H&M10014" });
    const other = label({ articleCode: "H&M14014", designColor: "red" });
    const beirut = withGermanGoodsBaleBrand([cream], "Beirut Factory");
    const german = withGermanGoodsBaleBrand([cream, other], "German Goods");
    expect(beirut[0].defaultLogo).toBeUndefined();
    expect(german[1]).toBe(other);
    expect(allHaveGermanGoodsBaleBanners(beirut)).toBe(false);
    expect(allHaveGermanGoodsBaleBanners(german)).toBe(false);
    expect(generateCombinedLabelsHtml(beirut)).not.toContain("/labels/hmd-white.jpg");
  });

  it("keeps only unbranded, non-priority labels eligible for monochrome RAW", () => {
    expect(requiresColorLabelPrinting([label()])).toBe(false);
    expect(requiresColorLabelPrinting([label({ articleCode: "HMD11001" })])).toBe(true);
    expect(requiresColorLabelPrinting([label({ customerLogoUrl: "/logo.png" })])).toBe(true);
    expect(requiresColorLabelPrinting([label({ priorityColor: "Blue" })])).toBe(true);
    expect(requiresColorLabelPrinting([label({ designColor: "custom" })])).toBe(true);
  });
});
