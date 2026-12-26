import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { getPriorityScanLetter } from "@shared/priorityScanColors";
import {
  escapePriorityText,
  formatLabelNum,
  priorityColorBoxCss,
  renderPriorityColorBox,
  validatePriorityLabelColor,
  type LabelData,
} from "./labelHtmlHelpers";

/** Display-only branding; never used to derive a bale or Priority Scan identity. */
export interface BaleLabelBranding {
  category: string;
  /** Missing on a brand that has no color yet; the panel is then white. */
  colorHex?: string;
  artworkUrl?: string;
}

export type BrandedLabelFormat = "sticker" | "paper" | "A4" | "A5";
export type BrandedLabelEntry = { label: LabelData; branding: BaleLabelBranding };

export const BRANDED_LABEL_DIMENSIONS = {
  sticker: { width: "3in", height: "1.97in", ratio: "3 / 1.97" },
  paper: { width: "76mm", height: "58.5mm", ratio: "76 / 58.5" },
  A4: { width: "210mm", height: "297mm", ratio: "210 / 297" },
  // A5 uses two portrait pages per bale. Preview both pages in order.
  A5: { width: "148mm", height: "210mm", ratio: "148 / 420" },
} as const;

function safeBrandColor(hex: string | null | undefined): string {
  const value = (hex ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  if (/^#[0-9a-f]{3}$/i.test(value)) {
    return (
      "#" +
      value
        .slice(1)
        .split("")
        .map((digit) => digit + digit)
        .join("")
    );
  }
  return "#FFFFFF";
}

function brandPanel(branding: BaleLabelBranding, paperBanner = false): string {
  const color = safeBrandColor(branding.colorHex);
  const artwork = branding.artworkUrl
    ? '<img class="brand-artwork" alt="Brand logo" src="' + escapePriorityText(branding.artworkUrl) + '" />'
    : "";
  return (
    '<aside class="brand-panel' +
    (paperBanner ? " a4-banner" : "") +
    '" style="--brand-color:' +
    color +
    '">' +
    artwork +
    "</aside>"
  );
}

function priorityMark(label: LabelData, format: BrandedLabelFormat): string {
  const color = validatePriorityLabelColor(label);
  const letter = getPriorityScanLetter(color);
  if (format !== "sticker" && color) {
    // This is the existing paper box and its exact saved-color/letter logic.
    return renderPriorityColorBox(label, "priority-mark paper-priority priority-color-box", true);
  }
  // Existing thermal sticker behavior: assigned letter in black on white.
  return letter
    ? '<div class="priority-mark sticker-priority sticker-priority-letter" aria-label="Priority letter ' +
        letter +
        '" data-priority-letter="' +
        letter +
        '">' +
        letter +
        "</div>"
    : "";
}

/** Scale by text length, retaining the full text and allowing multiple lines.
 * A second, measured fitting pass runs after the browser has loaded its fonts. */
function nameScale(name: string): number {
  return Math.max(2.2, Math.min(11, 146 / Math.max(12, Array.from(name).length)));
}

function nameMarkup(label: LabelData, nameOnly = false): string {
  return (
    '<div class="product-name' +
    (nameOnly ? " name-only-text" : "") +
    '" data-fit-text style="--name-scale:' +
    nameScale(label.productName) +
    'cqw">' +
    "<span>" +
    escapePriorityText(label.productName) +
    "</span></div>"
  );
}

function renderLabel(entry: BrandedLabelEntry, format: BrandedLabelFormat, showBrand = true) {
  const { label, branding } = entry;
  const priority = priorityMark(label, format);
  const image = label.barcodeDataUrl || erpEndpoints.barcode(label.referenceNumber);
  const sticker = format === "sticker";
  return (
    '<article class="branded-label ' +
    (sticker ? "label" : "code-label") +
    (showBrand ? "" : " a4-sticker-detail") +
    '">' +
    (showBrand ? brandPanel(branding) : "") +
    '<div class="label-details">' +
    nameMarkup(label) +
    '<div class="article-row"><div class="article-code" data-fit-text><span>' +
    escapePriorityText(label.articleCode) +
    "</span></div>" +
    '<div class="weight" data-fit-text><span>' +
    escapePriorityText(formatLabelNum(label.approxWeightKg)) +
    " KG</span></div></div>" +
    '<div class="metadata">' +
    priority +
    "</div>" +
    '<div class="barcode-area"><img class="barcode-img' +
    (sticker ? " ref-barcode-img" : "") +
    '" data-print-barcode src="' +
    escapePriorityText(image) +
    '" alt="Barcode" /></div>' +
    '<div class="reference" data-fit-text><span>' +
    (/^REF/i.test(label.referenceNumber.trim()) ? "" : "REF ") +
    '<span class="reference-number">' +
    escapePriorityText(label.referenceNumber) +
    "</span></span></div></div></article>"
  );
}

function renderNameOnly(entry: BrandedLabelEntry): string {
  return (
    '<article class="branded-label name-only-label">' +
    brandPanel(entry.branding) +
    '<div class="label-details">' +
    nameMarkup(entry.label, true) +
    "</div></article>"
  );
}

function renderA4Logo(entry: BrandedLabelEntry): string {
  return '<div class="branded-label a4-logo-block">' + brandPanel(entry.branding, true) + "</div>";
}

function renderA4Name(entry: BrandedLabelEntry): string {
  return (
    '<article class="branded-label name-only-label a4-name-block"><div class="label-details">' +
    nameMarkup(entry.label, true) +
    "</div></article>"
  );
}

function renderPages(entry: BrandedLabelEntry, format: BrandedLabelFormat): string {
  if (format === "A4") {
    const logo = renderA4Logo(entry);
    const name = renderA4Name(entry);
    return (
      '<section class="print-page a4-page"><div class="a4-top-half">' +
      logo +
      '<div class="a4-detail-row">' +
      name +
      renderLabel(entry, "A4", false) +
      "</div></div>" +
      '<div class="a4-bottom-half">' +
      logo +
      name +
      "</div></section>"
    );
  }
  const label = renderLabel(entry, format);
  if (format === "A5") {
    return (
      '<section class="print-page a5-page a5-page1">' +
      label +
      "</section>" +
      '<section class="print-page a5-page a5-page2">' +
      renderNameOnly(entry) +
      "</section>"
    );
  }
  return (
    '<section class="print-page ' +
    (format === "sticker" ? "sticker-page" : "paper-detail-page") +
    '">' +
    label +
    "</section>"
  );
}

const layoutCss = [
  "* {box-sizing:border-box;margin:0;padding:0;}",
  "html,body {margin:0;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif;}",
  ".print-page {background:#fff;break-inside:avoid;page-break-inside:avoid;break-after:page;page-break-after:always;overflow:hidden;}",
  ".print-page:last-child {break-after:auto;page-break-after:auto;}",
  ".branded-label {width:100%;height:100%;display:grid;grid-template-columns:25.6% minmax(0,1fr);grid-template-rows:minmax(0,1fr);container-type:inline-size;overflow:hidden;background:#fff;break-inside:avoid;page-break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact;}",
  ".brand-panel {height:100%;min-width:0;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2cqw;padding:2cqw 1.5cqw;background:var(--brand-color);overflow:hidden;}",
  ".brand-artwork {display:block;width:100%;min-height:0;max-height:100%;flex:1 1 auto;object-fit:contain;object-position:center;}",
  ".label-details {min-width:0;height:100%;padding:2cqw 2.5cqw 1.5cqw;display:grid;grid-template-rows:minmax(0,1fr) 10% auto minmax(0,38%) 8%;gap:.8cqw;overflow:hidden;}",
  ".product-name {min-height:0;display:flex;align-items:center;font-family:Impact,'Arial Black','Arial Narrow',Arial,sans-serif;font-size:var(--name-scale);line-height:1;font-weight:900;text-transform:uppercase;overflow-wrap:anywhere;}",
  ".product-name span,.article-code span,.weight span,.reference span {min-width:0;max-width:100%;}",
  ".article-row {min-width:0;min-height:0;border-top:.35cqw solid #000;border-bottom:.35cqw solid #000;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,43%);align-items:stretch;gap:1cqw;font:900 4.7cqw/1.05 Arial,Helvetica,sans-serif;}",
  ".article-code,.weight {min-width:0;min-height:0;display:flex;align-items:center;overflow-wrap:anywhere;}.weight {justify-content:flex-end;text-align:right;}",
  ".metadata {display:flex;justify-content:flex-end;align-items:center;gap:1cqw;min-height:0;font:700 2.7cqw/1 Arial,Helvetica,sans-serif;}",
  ".priority-mark {display:flex;align-items:center;justify-content:center;flex-shrink:0;white-space:nowrap;font-weight:900;line-height:1;-webkit-print-color-adjust:exact;print-color-adjust:exact;}",
  ".sticker-priority {width:9mm;height:10mm;background:#fff;color:#000 !important;-webkit-text-fill-color:#000;font:900 24pt/1 Arial,Helvetica,sans-serif;}",
  // Ten narrow modules of whitespace at both ends, including short numeric Code 128 references.
  ".barcode-area {min-width:0;min-height:0;display:flex;align-items:stretch;justify-content:center;background:#fff;padding:0 11%;}",
  ".barcode-img {display:block;width:100%;height:100%;min-height:0;object-fit:fill;image-rendering:pixelated;}",
  ".reference {display:flex;align-items:center;justify-content:center;min-height:0;text-align:center;font:900 3.6cqw/1 Arial,Helvetica,sans-serif;letter-spacing:.1cqw;overflow-wrap:anywhere;}",
  ".name-only-label .label-details {display:flex;align-items:center;justify-content:center;}",
  ".name-only-text {width:100%;height:100%;justify-content:center;text-align:center;font-size:calc(var(--name-scale) * 1.25);}",
].join("\n");

function formatCss(format: BrandedLabelFormat, preview: boolean): string {
  const d = BRANDED_LABEL_DIMENSIONS[format];
  const page = preview
    ? ".print-page {width:100%;aspect-ratio:" +
      d.width.replace(/(?:mm|in)$/, "") +
      " / " +
      d.height.replace(/(?:mm|in)$/, "") +
      ";}"
    : ".print-page {width:" + d.width + ";height:" + d.height + ";}";
  // One A4 sheet: large upper/lower artwork, one sticker-sized detail at
  // the right of the first half, and a name-only lower half.
  if (format === "A4") {
    return (
      page +
      ".a4-page {display:grid;grid-template-rows:minmax(0,1fr) minmax(0,1fr);}" +
      // The upper detail ends 3 mm before the fold/cut at exactly 148.5 mm.
      // Keep the right-hand sticker at 76.2 x 50 mm and the outer margins at 5 mm.
      (preview
        ? ".a4-top-half,.a4-bottom-half {padding:2.381%;}.a4-top-half {padding-bottom:1.429%;grid-template-rows:minmax(0,1fr) 35.59%;}.a4-bottom-half {grid-template-rows:minmax(0,1fr) 36.1%;}"
        : ".a4-top-half,.a4-bottom-half {padding:5mm;grid-template-rows:minmax(0,1fr) 50mm;}.a4-top-half {padding-bottom:3mm;}") +
      ".a4-top-half,.a4-bottom-half {display:grid;min-height:0;gap:2%;}" +
      ".a4-name-block .label-details {padding-top:6cqw;}" +
      ".a4-logo-block,.a4-name-block,.a4-sticker-detail {grid-template-columns:minmax(0,1fr);}" +
      ".a4-logo-block .brand-panel {background:#fff;color:#000;gap:0;padding:.5cqw;}" +
      ".a4-logo-block .brand-artwork {max-height:100%;width:100%;object-fit:contain;}" +
      ".a4-detail-row {display:grid;grid-template-columns:minmax(0,1fr) 38.1%;gap:3%;align-items:stretch;min-height:0;}" +
      ".a4-sticker-detail {border:.25mm solid #000;}" +
      ".a4-sticker-detail .label-details {padding:1.3cqw 2cqw 1.2cqw;grid-template-rows:minmax(0,1fr) 12% auto minmax(0,31%) 10%;}" +
      priorityColorBoxCss(25, 14) +
      (preview
        ? ".paper-priority.priority-color-box {width:32.81cqw;height:18.37cqw;}.priority-color-box-letter {font-size:13.89cqw;}"
        : "")
    );
  }
  // Keep the 80 mm reserved top on the existing preprinted A5 first sheet,
  // and 10 mm top on the name-only second sheet; print inside safe margins.
  if (format === "A5") {
    return (
      page +
      (preview
        ? ".a5-page1 {padding:55.405% 3.378% 3.378%;}.a5-page2 {padding:6.757% 3.378% 3.378%;}"
        : ".a5-page1 {padding:82mm 5mm 5mm;}.a5-page2 {padding:10mm 5mm 5mm;}") +
      priorityColorBoxCss(22, 12) +
      (preview
        ? ".paper-priority.priority-color-box {width:15.94cqw;height:8.696cqw;}.priority-color-box-letter {font-size:6.391cqw;}"
        : "")
    );
  }
  if (format === "paper") {
    return (
      page +
      priorityColorBoxCss(25, 14) +
      (preview
        ? ".paper-priority.priority-color-box {width:32.895cqw;height:18.421cqw;}.priority-color-box-letter {font-size:13.925cqw;}"
        : "")
    );
  }
  // Sticker-only layout: keep the barcode immediately below the ruled row,
  // with the large readable reference and fixed Priority Scan letter below.
  return (
    page +
    ".sticker-page .branded-label {grid-template-columns:30% minmax(0,1fr);}" +
    ".sticker-page .brand-panel {background:#fff;padding:1.2cqw .5cqw;gap:0;}" +
    ".sticker-page .brand-artwork {filter:grayscale(1);}" +
    ".sticker-page .label-details {padding:1.5cqw 2cqw 1.5cqw 1cqw;grid-template-columns:minmax(0,1fr) 12.5cqw;grid-template-rows:minmax(0,1fr) 12% 36% 23%;gap:.65cqw;}" +
    ".sticker-page .product-name,.sticker-page .article-row,.sticker-page .barcode-area {grid-column:1/-1;}" +
    ".sticker-page .product-name {grid-row:1;}.sticker-page .article-row {grid-row:2;}.sticker-page .barcode-area {grid-row:3;}" +
    ".sticker-page .reference {grid-row:4;grid-column:1;font-size:6.3cqw;letter-spacing:0;}" +
    ".sticker-page .metadata {grid-row:4;grid-column:2;align-items:center;justify-content:flex-end;}" +
    ".sticker-page .metadata:empty ~ .reference {grid-column:1/-1;}" +
    ".sticker-page .sticker-priority {width:100%;height:100%;font-size:11.11cqw;}"
  );
}

/** One shared HTML document for preview and actual printer entry points. */
export function generateBrandedBaleLabelBatch(
  entries: BrandedLabelEntry[],
  format: BrandedLabelFormat,
  preview = false
): string {
  const d = BRANDED_LABEL_DIMENSIONS[format];
  const pages = entries
    .map((entry) => {
      const rendered = renderPages(entry, format);
      // Render once, then repeat the exact same sticker page in its original
      // batch position. QZ submits one job per printer, so mixed counts need
      // separate pages rather than QZ's job-wide copies setting.
      return format === "sticker" && !preview && entry.label.stickerCopies === 2 ? rendered.repeat(2) : rendered;
    })
    .join("");
  const title = format === "sticker" ? "Sticker Labels" : format === "paper" ? "Paper Detail" : format + " Bale Labels";
  return (
    '<!doctype html><html><head><meta charset="utf-8"><title>' +
    title +
    "</title><style>" +
    "@page { size: " +
    d.width +
    " " +
    d.height +
    "; margin:0; }" +
    layoutCss +
    formatCss(format, preview) +
    '</style></head><body class="' +
    format.toLowerCase() +
    '">' +
    pages +
    "</body></html>"
  );
}

export function generateBrandedBaleLabelHtml(
  label: LabelData,
  branding: BaleLabelBranding,
  format: BrandedLabelFormat = "sticker",
  preview = false
): string {
  return generateBrandedBaleLabelBatch([{ label, branding }], format, preview);
}
