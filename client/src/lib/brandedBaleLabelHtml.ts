import { getPriorityScanLetter, getPriorityScanLetterInk } from "@shared/priorityScanColors";
import { escapePriorityText, formatLabelNum, validatePriorityLabelColor, type LabelData } from "./labelHtmlHelpers";

/** Display-only branding. It must never be used to derive a bale or Priority Scan identity. */
export interface BaleLabelBranding {
  category: string;
  colorHex: string;
  artworkUrl?: string;
}

export type BrandedLabelFormat = "sticker" | "paper";

export const BRANDED_LABEL_DIMENSIONS = {
  sticker: { width: "3in", height: "1.97in", ratio: "3 / 1.97" },
  // This is the existing A4 detail area, not a replacement for the A4 sheet.
  paper: { width: "76mm", height: "58.5mm", ratio: "76 / 58.5" },
} as const;

function safeBrandColor(hex: string): string {
  return /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#FFFFFF";
}

function brandInk(hex: string): string {
  const [red, green, blue] = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  return (red * 299 + green * 587 + blue * 114) / 1000 >= 150 ? "#000000" : "#FFFFFF";
}

function brandPanel(branding: BaleLabelBranding): string {
  const color = safeBrandColor(branding.colorHex);
  const ink = brandInk(color);
  const artwork = branding.artworkUrl
    ? '<img class="brand-artwork" alt="Brand logo" src="' + escapePriorityText(branding.artworkUrl) + '" />'
    : "";
  return '<aside class="brand-panel" style="--brand-color:' + color + ';--brand-ink:' + ink + '">'
    + artwork + '<div class="brand-category">' + escapePriorityText(branding.category) + '</div></aside>';
}

function priorityMark(label: LabelData, format: BrandedLabelFormat): string {
  const color = validatePriorityLabelColor(label);
  const letter = getPriorityScanLetter(color);
  // Do not infer priority from the logo's background. Historical colors outside
  // the approved palette still print as solid colors on paper, with no letter.
  if (format === "paper" && color) {
    const ink = letter ? getPriorityScanLetterInk(color) : "#000000";
    return '<div class="priority-mark paper-priority" data-priority-color="' + color
      + '" style="background-color:' + color + ';color:' + ink + '" role="img" aria-label="Priority color '
      + color + (letter ? ', letter ' + letter : "") + '">'
      + (letter ? '<span data-priority-letter="' + letter + '">' + letter + '</span>' : "") + '</div>';
  }
  // Existing thermal sticker behavior: assigned letter in black on white.
  return letter
    ? '<div class="priority-mark sticker-priority" aria-label="Priority letter ' + letter
      + '" data-priority-letter="' + letter + '">' + letter + '</div>'
    : "";
}

function nameScale(name: string): number {
  // Generous display type for short names; names can wrap instead of being truncated.
  return Math.max(3.1, Math.min(8.8, 106 / Math.max(12, Array.from(name).length)));
}

function renderLabel(label: LabelData, branding: BaleLabelBranding, format: BrandedLabelFormat): string {
  const priority = priorityMark(label, format);
  const image = label.barcodeDataUrl || "/api/barcode/" + encodeURIComponent(label.referenceNumber);
  return '<article class="branded-label">' + brandPanel(branding) + '<main class="label-details">'
    + '<div class="product-name" style="--name-scale:' + nameScale(label.productName) + 'cqw">'
    + escapePriorityText(label.productName) + '</div>'
    + '<div class="article-row"><div class="article-code">' + escapePriorityText(label.articleCode) + '</div>'
    + '<div class="weight">' + escapePriorityText(formatLabelNum(label.approxWeightKg)) + ' KG</div></div>'
    + '<div class="metadata"><span>PIECES: ' + escapePriorityText(formatLabelNum(label.pieces)) + '</span>'
    + priority + '</div>'
    + '<div class="barcode-area"><img class="barcode-img" src="' + escapePriorityText(image)
    + '" alt="Barcode" /></div>'
    + '<div class="reference"><span>REF</span> <span class="reference-number">'
    + escapePriorityText(label.referenceNumber) + '</span></div></main></article>';
}

const labelCss = [
  "* {box-sizing:border-box;margin:0;padding:0;}",
  "html,body {margin:0;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif;}",
  ".branded-label {display:grid;grid-template-columns:25.6% minmax(0,1fr);container-type:inline-size;overflow:hidden;background:#fff;break-inside:avoid;page-break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact;}",
  ".brand-panel {height:100%;min-width:0;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2cqw;padding:2cqw 1.5cqw;background:var(--brand-color);color:var(--brand-ink);overflow:hidden;}",
  ".brand-artwork {display:block;width:100%;min-height:0;max-height:73%;flex:1 1 auto;object-fit:contain;object-position:center;}",
  ".brand-category {width:100%;flex-shrink:0;text-align:center;font:900 3cqw/1.15 Arial,Helvetica,sans-serif;letter-spacing:.15cqw;overflow-wrap:anywhere;text-transform:uppercase;}",
  ".label-details {min-width:0;height:100%;padding:2.4cqw 3cqw 1.8cqw;display:flex;flex-direction:column;gap:1cqw;overflow:hidden;}",
  ".product-name {min-height:0;flex:1 1 24%;display:flex;align-items:center;font-family:Impact,'Arial Black','Arial Narrow',Arial,sans-serif;font-size:var(--name-scale);line-height:.98;font-weight:900;text-transform:uppercase;overflow-wrap:anywhere;}",
  ".article-row {min-width:0;border-top:.35cqw solid #000;border-bottom:.35cqw solid #000;display:flex;justify-content:space-between;align-items:center;gap:1cqw;padding:1.2cqw 0;font:900 4.6cqw/1.05 Arial,Helvetica,sans-serif;}",
  ".article-code {min-width:0;overflow-wrap:anywhere;}.weight {flex-shrink:0;white-space:nowrap;}",
  ".metadata {display:flex;justify-content:space-between;align-items:center;gap:1cqw;min-height:3cqw;font:700 2.7cqw/1 Arial,Helvetica,sans-serif;}",
  ".priority-mark {display:flex;align-items:center;justify-content:center;flex-shrink:0;white-space:nowrap;font-weight:900;line-height:1;border-radius:.7cqw;-webkit-print-color-adjust:exact;print-color-adjust:exact;}",
  ".paper-priority {width:16cqw;height:8cqw;font-size:7cqw;}.sticker-priority {width:10cqw;height:8cqw;background:#fff;color:#000;font-size:7cqw;}",
  ".barcode-area {flex:1 1 35%;min-height:7cqw;display:flex;align-items:stretch;justify-content:center;background:#fff;padding:0 1.2cqw;}",
  ".barcode-img {display:block;width:100%;height:100%;min-height:0;object-fit:fill;image-rendering:pixelated;}",
  ".reference {flex-shrink:0;text-align:center;font:900 3.5cqw/1.05 Arial,Helvetica,sans-serif;letter-spacing:.12cqw;overflow-wrap:anywhere;}",
].join("\n");

/**
 * Phase 1 template. Used by settings/relabeling previews; the existing print
 * orchestrators remain the production authority until format integration and
 * physical barcode/priority verification are complete.
 */
export function generateBrandedBaleLabelHtml(
  label: LabelData,
  branding: BaleLabelBranding,
  format: BrandedLabelFormat = "sticker",
  preview = false,
): string {
  const dimensions = BRANDED_LABEL_DIMENSIONS[format];
  const width = preview ? "100%" : dimensions.width;
  const height = preview ? "100%" : dimensions.height;
  return '<!doctype html><html><head><meta charset="utf-8"><title>Bale label</title><style>'
    + '@page { size: ' + dimensions.width + ' ' + dimensions.height + '; margin:0; }'
    + 'html,body {width:' + width + ';height:' + height + ';}'
    + '.branded-label {width:' + width + ';height:' + height + ';}' + labelCss
    + '</style></head><body>' + renderLabel(label, branding, format) + '</body></html>';
}
