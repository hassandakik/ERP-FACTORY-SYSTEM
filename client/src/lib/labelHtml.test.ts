/**
 * Printed stock labels.
 *
 * These three generators produce the HTML that goes to a printer and ends up
 * stuck on a bale: a barcode, the reference number under it, the article code,
 * the piece count and the approximate weight. A label that prints the wrong
 * reference number under a barcode is worse than one that fails to print, and
 * nothing here was covered beyond the number formatter.
 */
import {
  allHaveGermanGoodsBaleBanners,
  needsFactoryBaleBannerPicker,
  withGermanGoodsBaleBrand,
} from "./germanGoodsBaleLabels";
import { defined } from "@shared/defined";
import { describe, expect, it } from "vitest";
import { getPriorityScanLetter, getPriorityScanLetterInk, PRIORITY_SCAN_COLORS } from "@shared/priorityScanColors";
import {
  A4_DESIGN_OPTIONS,
  formatLabelNum,
  generateA5LabelsHtml,
  generateCombinedLabelsHtml,
  generateStickerLabelsHtml,
  renderLegacyPriorityLogo,
  renderPriorityColorBox,
  resolvePriorityLabelColor,
  validatePriorityLabelColor,
  type LabelData,
} from "./labelHtml";

function label(overrides: Partial<LabelData> = {}): LabelData {
  return {
    referenceNumber: "REF-001",
    articleCode: "ART-100",
    pieces: 12,
    approxWeightKg: "45.5",
    productName: "Rice 5kg",
    ...overrides,
  };
}

describe("label numbers", () => {
  it("prints a whole number without decimals", () => {
    expect(formatLabelNum(12)).toBe("12");
    expect(formatLabelNum("40.000")).toBe("40");
  });

  it("keeps up to three decimals for a fractional weight", () => {
    expect(formatLabelNum("45.5")).toBe("45.5");
    expect(formatLabelNum(45.6789)).toBe("45.679");
  });

  it("passes text through unchanged when it is not a number", () => {
    // Better a label showing what it was given than one showing NaN.
    expect(formatLabelNum("N/A")).toBe("N/A");
  });
});

describe("A4 labels", () => {
  it("offers the banner picker only for A4 reprints where a choice is still needed", () => {
    const automatic = withGermanGoodsBaleBrand([label({ articleCode: "H&M11003" })], "German Goods");
    const mixed = [...automatic, label()];
    expect(needsFactoryBaleBannerPicker("A4", undefined, automatic)).toBe(false);
    expect(needsFactoryBaleBannerPicker("A4", undefined, mixed)).toBe(true);
    expect(needsFactoryBaleBannerPicker("A4", "gold", mixed)).toBe(false);
    expect(needsFactoryBaleBannerPicker("A5", undefined, mixed)).toBe(false);
    expect(needsFactoryBaleBannerPicker("A4", undefined, [])).toBe(true);
  });

  it("prints one page per label", () => {
    const html = generateCombinedLabelsHtml([label(), label({ referenceNumber: "REF-002" })]);

    expect(html.match(/class="a4-page"/g)).toHaveLength(2);
    expect(html).toContain("REF-001");
    expect(html).toContain("REF-002");
  });

  it("puts the reference, article, pieces and weight on the label", () => {
    const html = generateCombinedLabelsHtml([label()]);

    expect(html).toContain("ART-100");
    expect(html).toContain(">12<");
    expect(html).toContain("45.5 KGS");
    expect(html).toContain("Rice 5kg");
  });

  it("falls back to the barcode endpoint when no image was prefetched", () => {
    const html = generateCombinedLabelsHtml([label({ referenceNumber: "REF/001 A" })]);

    // The reference goes into a URL, so it has to be encoded or a reference
    // containing a slash would request a different path entirely.
    expect(html).toContain("/api/barcode/REF%2F001%20A");
  });

  it("uses a prefetched barcode image when one is supplied", () => {
    const html = generateCombinedLabelsHtml([label({ barcodeDataUrl: "data:image/png;base64,AAA" })]);

    expect(html).toContain("data:image/png;base64,AAA");
    expect(html).not.toContain("/api/barcode/REF-001");
  });

  it("prefers the customer logo over the house logo", () => {
    const html = generateCombinedLabelsHtml([label({ customerLogoUrl: "https://example.test/logo.png" })]);

    expect(html).toContain("https://example.test/logo.png");
  });

  it("lets a label choose its own banner over the batch default", () => {
    const [first, second] = A4_DESIGN_OPTIONS;
    const html = generateCombinedLabelsHtml([label({ designColor: second.value })], first.value);

    // Printing uses the full-resolution original, never the thumbnail the
    // picker shows on screen.
    expect(html).toContain(`/labels/hmd-${second.value}.jpg`);
    expect(html).not.toContain(`/labels/hmd-${first.value}.jpg`);
    expect(html).not.toContain("previews/");
  });

  it("produces a printable document for an empty batch", () => {
    const html = generateCombinedLabelsHtml([]);

    expect(html).toContain("<html>");
    expect(html).not.toContain('class="a4-page"');
  });
});

describe("A5 and sticker labels", () => {
  it("prints every A5 label with its own reference", () => {
    const html = generateA5LabelsHtml([label(), label({ referenceNumber: "REF-002" })]);

    expect(html).toContain("REF-001");
    expect(html).toContain("REF-002");
    expect(html).toContain("Rice 5kg");
  });

  it("prints every sticker with its own reference", () => {
    const html = generateStickerLabelsHtml([label(), label({ referenceNumber: "REF-002" })]);

    expect(html).toContain("REF-001");
    expect(html).toContain("REF-002");
    expect(html).toContain("ART-100");
  });

  it("sets a page size on each layout so the printer does not guess", () => {
    expect(generateCombinedLabelsHtml([label()])).toContain("@page");
    expect(generateA5LabelsHtml([label()])).toContain("@page");
    expect(generateStickerLabelsHtml([label()])).toContain("@page");
  });
});

describe("Automatic Priority Printing labels", () => {
  const paperPrinters = [generateCombinedLabelsHtml, generateA5LabelsHtml];
  const printers = [...paperPrinters, generateStickerLabelsHtml];

  function stripPriorityLogo(html: string): string {
    return html
      .replace(/<div class="(?:logo-img|sticker-logo) priority-color-box"[^>]*><\/div>/g, "<LOGO>")
      .replace(/<span class="(?:logo-img|sticker-logo) label-logo-spacer"[^>]*><\/span>/g, "<LOGO>");
  }

  it("retains saved A4/A5 priority colors without a default HMD mark", () => {
    const bale = label({ priorityColor: "#dc2626", priorityOrderId: 123, priorityNumber: 1 });
    for (const print of paperPrinters) {
      const html = print([bale]);
      const doc = new DOMParser().parseFromString(html, "text/html");
      const boxes = doc.querySelectorAll(".priority-color-box");
      expect(boxes).toHaveLength(1);
      const box = boxes[0] as HTMLElement;
      expect(box.tagName).toBe("DIV");
      expect(box.children).toHaveLength(0);
      expect(box.textContent).toBe("");
      expect(box.dataset.priorityColor).toBe("#dc2626");
      expect(box.style.backgroundColor).toBe("rgb(220, 38, 38)");
      expect(box.style.getPropertyPriority("background-color")).toBe("important");
      expect(box.style.getPropertyValue("print-color-adjust")).toBe("exact");
      expect(html).toContain("border-radius: 2mm");
      expect(doc.querySelector(".priority-hmd-logo")).toBeNull();
      expect(html).toContain("REF-001");
      expect(html).toContain("ART-100");
      expect(html).toContain("/api/barcode/REF-001");
    }
  });

  it.each([
    ["A4", generateCombinedLabelsHtml, "25mm", "14mm"],
    ["A5", generateA5LabelsHtml, "22mm", "12mm"],
  ] as const)("sizes the %s color box to its logo area on screen and in print", (_name, print, width, height) => {
    const html = print([label({ priorityColor: "#39FF14" })]);
    const [screenCss, printCss = ""] = html.split("@media print");
    // The preview must show the box (an empty div with no width renders invisibly).
    expect(screenCss).toContain(`.priority-color-box { width: ${width}; height: ${height}; border-radius: 2mm;`);
    // Print keeps the preview size; it only forces the background to print.
    const printRule = printCss.match(/\.priority-color-box \{[^}]*\}/)?.[0] ?? "";
    expect(printRule).toContain("print-color-adjust: exact !important");
    expect(printRule).not.toMatch(/width|height/);
  });

  it("keeps an uploaded customer logo for historical colors with no fixed letter", () => {
    for (const color of ["#dc2626", "Blue", "Navy"]) {
      for (const logoUrl of [undefined, "https://example.test/customer-logo.png"]) {
        const sticker = generateStickerLabelsHtml([
          label({ priorityColor: color, customerLogoUrl: logoUrl, referenceNumber: "REF/001 A" }),
        ]);
        const ordinary = generateStickerLabelsHtml([label({ customerLogoUrl: logoUrl, referenceNumber: "REF/001 A" })]);
        expect(sticker).toBe(ordinary);
        const doc = new DOMParser().parseFromString(sticker, "text/html");
        expect(doc.querySelector(".sticker-logo")?.getAttribute("alt")).toBe(logoUrl ? "Logo" : null);
        expect(Boolean(doc.querySelector(".label-logo-spacer"))).toBe(!logoUrl);
        expect(doc.querySelector(".sticker-priority-letter")).toBeNull();
        expect(doc.querySelector(".priority-color-box")).toBeNull();
      }
    }
  });

  it.each(PRIORITY_SCAN_COLORS)(
    "prints the fixed %s letter beside the logo on a white sticker, with no color fill",
    (color) => {
      const expectedLetter = getPriorityScanLetter(color);
      expect(expectedLetter).not.toBeNull();
      for (const logoUrl of [undefined, "https://example.test/customer-logo.png"]) {
        const html = generateStickerLabelsHtml([
          label({ priorityColor: color, customerLogoUrl: logoUrl, referenceNumber: "REF/001 A" }),
        ]);
        const doc = new DOMParser().parseFromString(html, "text/html");
        const top = doc.querySelector(".sticker-page .label-top .logo-section");
        expect(top?.classList.contains("sticker-logo-with-letter")).toBe(true);
        expect(top?.children).toHaveLength(2);
        const logo = top?.querySelector("img.sticker-logo");
        if (logoUrl) {
          expect(logo?.getAttribute("alt")).toBe("Logo");
          expect(logo?.getAttribute("src")).toBe(logoUrl);
        } else {
          expect(logo).toBeNull();
          expect(top?.querySelector(".label-logo-spacer")).not.toBeNull();
        }
        const letter = top?.querySelector(".sticker-priority-letter");
        expect(letter?.textContent).toBe(expectedLetter);
        expect(letter?.getAttribute("data-priority-letter")).toBe(expectedLetter);
        expect(letter?.previousElementSibling).toBe(logo ?? top?.querySelector(".label-logo-spacer"));
        expect(html).toContain("font: 900 24pt/1 Arial");
        expect(html).toContain("width: 9mm; height: 10mm");
        expect(html).toContain("max-width: 37mm");
        expect(html).toContain("background: transparent !important");
        expect(html).toContain("@page { size: 3in 1.97in");
        expect(html).not.toContain(".priority-color-box {");
        expect(html).not.toContain("data-priority-color");
        expect(html).toContain("/api/barcode/REF%2F001%20A");
        expect(html).toContain("ART-100");
        expect(html).toContain("45.5 KGS");
      }
    }
  );

  it.each([
    ["A4", generateCombinedLabelsHtml, "25mm", "14mm", "30pt"],
    ["A5", generateA5LabelsHtml, "22mm", "12mm", "25pt"],
  ] as const)(
    "centers the fixed color letter inside the %s box without exceeding its bounds",
    (_format, print, width, height, font) => {
      for (const color of PRIORITY_SCAN_COLORS) {
        const html = print([label({ priorityColor: color })]);
        const doc = new DOMParser().parseFromString(html, "text/html");
        const box = doc.querySelector(".priority-color-box");
        const letter = box?.querySelector(".priority-color-box-letter") as HTMLElement | null;
        expect(box).not.toBeNull();
        expect(box?.getAttribute("data-priority-color")).toBe(color.toLowerCase());
        expect(letter?.textContent).toBe(getPriorityScanLetter(color));
        expect(letter?.getAttribute("data-priority-letter")).toBe(getPriorityScanLetter(color));
        expect(letter?.getAttribute("style")).toContain(`color: ${getPriorityScanLetterInk(color)} !important`);
        expect(letter?.style.getPropertyPriority("color")).toBe("important");
        expect(letter?.getAttribute("style")).toContain(
          `-webkit-text-fill-color: ${getPriorityScanLetterInk(color)} !important`
        );
        expect(box?.querySelector(".priority-color-box-text")).toBeNull();
        expect(html).toContain(`width: ${width}; height: ${height}`);
        expect(html).toContain("overflow: hidden; box-sizing: border-box");
        expect(html).toContain(`font: 900 ${font}/1 Arial`);
        expect(html).toContain("align-items: center; justify-content: center");
        expect(html).toContain("REF-001");
        expect(html).toContain("/api/barcode/REF-001");
      }
    }
  );

  it("keeps the exact ordinary A4/A5/sticker layout and large HMD banners for priority bales", () => {
    const [design] = A4_DESIGN_OPTIONS;
    const ordinary = label({ designColor: design.value });
    const priority = label({ designColor: design.value, priorityColor: "#2563eb" });
    for (const print of printers) {
      expect(stripPriorityLogo(print([priority]))).toBe(stripPriorityLogo(print([ordinary])));
    }
    // The large banner artwork is still printed twice per A4 page.
    const a4 = generateCombinedLabelsHtml([priority]);
    expect(a4.match(new RegExp(`/labels/hmd-${design.value}.jpg`, "g"))).toHaveLength(2);
    expect(a4).not.toContain("priority-print-a4");
    expect(a4).not.toMatch(/stripe/i);
    expect(generateA5LabelsHtml([priority])).toContain("a5-page a5-page1");
  });

  it("removes only the built-in logo and preserves barcode images, reference text, and customer logos", () => {
    for (const print of printers) {
      const plainHtml = print([label()]);
      const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
      const plain = parse(plainHtml);
      expect(plain.querySelector('img[alt="Logo"]')).toBeNull();
      expect(plain.querySelector(".label-logo-spacer")).not.toBeNull();
      const custom = parse(print([label({ customerLogoUrl: "https://example.test/customer.png" })]));
      expect(custom.querySelector('img[alt="Logo"]')?.getAttribute("src")).toBe("https://example.test/customer.png");
      const barcode = ".barcode-img, .ref-barcode-img";
      const reference = ".barcode-number, .ref-barcode-number";
      expect(plain.querySelector(barcode)?.getAttribute("src")).toBe("/api/barcode/REF-001");
      expect(plain.querySelector(barcode)?.outerHTML).toBe(custom.querySelector(barcode)?.outerHTML);
      expect(plain.querySelector(reference)?.textContent).toBe("REF-001");
    }
  });

  it("insets both A4 banners and keeps their slots separate from the barcode area", () => {
    const html = generateCombinedLabelsHtml([label({ articleCode: "HMD11001" })]);
    expect(html).toContain("height: 90mm; flex-shrink: 0; overflow: hidden; padding: 6mm 6mm 10mm;");
    expect(html).toContain(".a4-bottom-half .a4-preprint-gap { padding-top: 12mm; padding-bottom: 4mm; }");
    expect(html).toContain(".a4-banner-img { width: 100%; height: 100%; object-fit: contain;");
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelectorAll(".a4-preprint-gap > .a4-banner-img")).toHaveLength(2);
    expect(doc.querySelectorAll(".a4-top-content .barcode-img")).toHaveLength(1);
  });

  it("leaves ordinary labels with their original logo markup", () => {
    for (const print of printers) {
      const html = print([label({ customerLogoUrl: "https://example.test/logo.png" })]);
      expect(html).toContain('src="https://example.test/logo.png" alt="Logo"');
      expect(new DOMParser().parseFromString(html, "text/html").querySelector(".priority-color-box")).toBeNull();
    }
  });

  it("rejects invalid colors instead of printing a misleading priority label", () => {
    const malicious = label({ priorityColor: "red; position:absolute" });
    expect(resolvePriorityLabelColor(malicious.priorityColor)).toBeNull();
    for (const print of printers) {
      expect(() => print([malicious])).toThrow(/Unrecognized Priority Scan label color/);
    }
  });

  it("supports the exact hex and named priority colors configured in loading settings", () => {
    expect(resolvePriorityLabelColor("#DC2626")).toBe("#dc2626");
    expect(resolvePriorityLabelColor("#abc")).toBe("#aabbcc");
    expect(resolvePriorityLabelColor("Red")).toBe("#dc2626");
    expect(resolvePriorityLabelColor("Blue")).toBe("#2563eb");
    expect(resolvePriorityLabelColor("Green")).toBe("#16a34a");
    expect(resolvePriorityLabelColor("Navy")).toBe("#000080");
    expect(resolvePriorityLabelColor("Lime")).toBe("#00ff00");
    expect(resolvePriorityLabelColor("rgb(0,0,0);position:absolute")).toBeNull();
    expect(validatePriorityLabelColor(label())).toBeNull();
  });

  it("keeps sticker dimensions, article and reference unchanged", () => {
    const html = generateStickerLabelsHtml([label({ priorityColor: "Blue", priorityNumber: 2 })]);
    expect(html).toContain("@page { size: 3in 1.97in");
    expect(html).not.toContain("data-priority-color");
    expect(html).toContain('class="sticker-logo label-logo-spacer"');
    expect(html).not.toContain('class="sticker-priority-letter"');
    expect(html).toContain('class="ref-barcode-img"');
    expect(html).toContain("REF-001");
    expect(html).toContain("ART-100");
    expect(html).toContain("45.5 KGS");
  });

  it("handles mixed batches without applying a previous bale's priority color to ordinary labels", () => {
    const items = [
      label({ referenceNumber: "PRIORITY-01", priorityColor: "#dc2626" }),
      label({ referenceNumber: "NORMAL-02" }),
      label({ referenceNumber: "PRIORITY-03", priorityColor: "#2563eb" }),
    ];
    for (const print of paperPrinters) {
      const html = print(items);
      expect(new DOMParser().parseFromString(html, "text/html").querySelectorAll(".priority-color-box")).toHaveLength(
        2
      );
      expect(html).toContain('data-priority-color="#dc2626"');
      expect(html).toContain('data-priority-color="#2563eb"');
      const doc = new DOMParser().parseFromString(html, "text/html");
      const normalNumber = defined(
        [...doc.querySelectorAll(".barcode-number, .ref-barcode-number")].find(
          (node) => node.textContent === "NORMAL-02"
        ),
        "NORMAL-02 barcode number"
      );
      const normal = defined(normalNumber.closest(".code-label, .label"), "NORMAL-02 label");
      expect(normal).not.toBeNull();
      expect(normal.querySelector(".priority-color-box")).toBeNull();
      expect(normal.querySelector(".label-logo-spacer")).not.toBeNull();
    }
    const stickerDoc = new DOMParser().parseFromString(generateStickerLabelsHtml(items), "text/html");
    expect(stickerDoc.querySelectorAll(".priority-color-box")).toHaveLength(0);
    expect(stickerDoc.querySelectorAll(".sticker-logo.label-logo-spacer")).toHaveLength(items.length);
  });

  it("renders product text as escaped content", () => {
    const maliciousName = "PANT <img src=x onerror=alert(1)>";
    for (const print of printers) {
      const html = print([label({ priorityColor: "#dc2626", productName: maliciousName })]);
      expect(html).not.toContain("PANT <img src=x");
      expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    }
  });
});

describe("Pressing/Production priority logo replacement", () => {
  const paperPrinters = [generateCombinedLabelsHtml, generateA5LabelsHtml];

  it("never synthesizes a wordmark and preserves the saved color box", () => {
    expect(renderLegacyPriorityLogo({ referenceNumber: "R1" })).toBe("");
    expect(renderPriorityColorBox({ referenceNumber: "R1" })).toBe("");
    const html = renderLegacyPriorityLogo({ referenceNumber: "R1", priorityColor: "Blue" });
    expect(html).toContain("background-color: #2563eb !important");
    expect(html).toContain('data-priority-color="#2563eb"');
    // Historical colors without a fixed letter remain a plain saved-color box.
    expect(html).not.toContain('class="logo-text"');
    expect(html).not.toContain("INTERNATIONAL GROUP");
    const box = defined(
      new DOMParser().parseFromString(html, "text/html").querySelector(".priority-color-box"),
      "priority color box"
    );
    expect(box.children).toHaveLength(0);
    expect(box.textContent).toBe("");
    expect(() => renderLegacyPriorityLogo({ referenceNumber: "R1", priorityColor: "url(x)" })).toThrow(
      /Unrecognized Priority Scan label color/
    );
  });

  it.each(PRIORITY_SCAN_COLORS)("prints approved %s on A4/A5 only, without changing sticker barcodes", (color) => {
    for (const print of paperPrinters) {
      const input = label({ referenceNumber: "REF/001 A", priorityColor: color });
      const html = print([input]);
      expect(html).toContain(`data-priority-color="${color.toLowerCase()}"`);
      expect(html).toContain(`data-priority-letter="${getPriorityScanLetter(color)}"`);
      expect(html).toContain("/api/barcode/REF%2F001%20A");
      expect(html).toContain("REF/001 A");
      expect(input.priorityColor).toBe(color);
    }
    const sticker = generateStickerLabelsHtml([label({ referenceNumber: "REF/001 A", priorityColor: color })]);
    expect(sticker).not.toContain("data-priority-color");
    expect(sticker).toContain(`data-priority-letter="${getPriorityScanLetter(color)}"`);
    expect(sticker).toContain("/api/barcode/REF%2F001%20A");
    expect(renderLegacyPriorityLogo({ referenceNumber: "R1", priorityColor: color })).toContain(
      `data-priority-color="${color.toLowerCase()}"`
    );
  });
});

describe("German Goods artwork", () => {
  it("keeps other companies and unmatched codes out of the automatic assignment", () => {
    const cream = label({ articleCode: "H&M10014" });
    const other = label({ articleCode: "H&M14014", designColor: "red" });
    const beirut = withGermanGoodsBaleBrand([cream], "Beirut Factory");
    const german = withGermanGoodsBaleBrand([cream, other], "German Goods");
    expect(beirut[0].defaultLogo).toBeUndefined();
    expect(german[1]).toBe(other);
    expect(allHaveGermanGoodsBaleBanners(beirut)).toBe(false);
    expect(allHaveGermanGoodsBaleBanners(german)).toBe(false);
    expect(allHaveGermanGoodsBaleBanners(german.slice(0, 1))).toBe(true);
    expect(generateCombinedLabelsHtml(beirut)).not.toContain("/labels/hmd-white.jpg");
  });

  it.each([
    ["H&M10014", "white"],
    ["H&M11014", "purple"],
    ["H&M1204", "green"],
    ["H&M1304", "gold"],
  ])("prints %s with the uploaded %s banner, not a saved or manual override", (articleCode, slug) => {
    const markup = generateCombinedLabelsHtml(
      [label({ articleCode, defaultLogo: "H&M", designColor: "red" })],
      "purple"
    );
    const doc = new DOMParser().parseFromString(markup, "text/html");
    expect(Array.from(doc.querySelectorAll(".a4-banner-img"), (img) => img.getAttribute("src"))).toEqual([
      `/labels/hmd-${slug}.jpg?banner=v3`,
      `/labels/hmd-${slug}.jpg?banner=v3`,
    ]);
    expect(doc.querySelector(".logo-section")?.textContent?.trim()).toBe("");
    expect(doc.querySelector(".label-logo-spacer")).not.toBeNull();
  });

  it("uses the configured banner rather than synthesizing a wordmark for an unmatched German Goods code", () => {
    const parse = (markup: string) => new DOMParser().parseFromString(markup, "text/html");
    const withDesign = parse(
      generateCombinedLabelsHtml([label({ articleCode: "H&M14014", defaultLogo: "H&M", designColor: "red" })])
    );
    expect(Array.from(withDesign.querySelectorAll(".a4-banner-img"), (node) => node.getAttribute("src"))).toEqual([
      "/labels/hmd-red.jpg?banner=v3",
      "/labels/hmd-red.jpg?banner=v3",
    ]);
    expect(withDesign.querySelectorAll(".a4-company-wordmark")).toHaveLength(0);

    const withoutBanner = parse(generateCombinedLabelsHtml([label({ articleCode: "ART-100", defaultLogo: "H&M" })]));
    expect(withoutBanner.querySelectorAll(".a4-banner-img, .a4-company-wordmark")).toHaveLength(0);
  });
});
