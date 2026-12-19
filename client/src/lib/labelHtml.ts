import { inferBaleGrade } from "@shared/baleArticleCodes";
import { getPriorityScanLetter } from "@shared/priorityScanColors";
import {
  formatLabelNum,
  validatePriorityLabelColor,
  escapePriorityText,
  renderPriorityColorBox,
  priorityColorBoxCss,
  detailBlockCss,
  getDesignBannerUrl,
} from "./labelHtmlHelpers";
import { germanGoodsBaleBanner } from "./germanGoodsBaleLabels";
import type { LabelData, A4DesignColor } from "./labelHtmlHelpers";
export {
  formatLabelNum,
  resolvePriorityLabelColor,
  validatePriorityLabelColor,
  renderPriorityColorBox,
  priorityColorBoxCss,
  renderLegacyPriorityLogo,
  A4_DESIGN_OPTIONS,
  setBannerTimestamps,
  prefetchBannersForPrint,
} from "./labelHtmlHelpers";
export type { LabelData, A4DesignColor } from "./labelHtmlHelpers";

function getHeaderImage(code: string): string {
  const grade = inferBaleGrade(code);
  if (grade === "#1") return getDesignBannerUrl("purple");
  if (grade === "#2") return getDesignBannerUrl("green");
  if (grade === "#3") return getDesignBannerUrl("gold");
  if (grade === "#4") return getDesignBannerUrl("white");
  return "";
}

const companyWordmarkCss =
  ".company-label-wordmark { display: flex; align-items: center; color: #000; font: 900 13pt/1 Arial, Helvetica, sans-serif; white-space: nowrap; }";

/** Preserve customer logos and saved priority colors over the default wordmark. */
function renderSmallLabelLogo(label: LabelData, cssClass = "logo-img", showPriorityColor = true): string {
  // Keep validation for all formats, but only paper labels visualize priority colors.
  const color = validatePriorityLabelColor(label);
  if (!color || !showPriorityColor) {
    if (label.defaultLogo === "H&M" && !label.customerLogoUrl) {
      return `<span class="${cssClass} company-label-wordmark">H&amp;M</span>`;
    }
    if (label.customerLogoUrl) {
      return `<img class="${cssClass}" src="${label.customerLogoUrl}" alt="Logo" />`;
    }
    // Keep the original header height so the barcode stays in the same place.
    return `<span class="${cssClass} label-logo-spacer" aria-hidden="true"></span>`;
  }
  return renderPriorityColorBox(label, `${cssClass} priority-color-box`, true, false);
}

function buildDetailBlock(label: LabelData) {
  return `<div class="code-label">
    <div class="label-top">
      <div class="logo-section">
        ${renderSmallLabelLogo(label)}
      </div>
      <div class="info-section">
        <div class="info-row"><span class="info-key">PIECES:</span> <span class="info-val">${formatLabelNum(label.pieces)}</span></div>
        <div class="info-row"><span class="info-key">ARTICLE:</span> <span class="info-val">${escapePriorityText(label.articleCode)}</span></div>
        <div class="info-row"><span class="info-key">APRX WEIGHT:</span> <span class="info-val">${formatLabelNum(label.approxWeightKg)} KGS</span></div>
      </div>
    </div>
    <div class="barcode-area">
      <img class="barcode-img" src="${label.barcodeDataUrl || `/api/barcode/${encodeURIComponent(label.referenceNumber)}`}" alt="Barcode" />
      <div class="barcode-number">${escapePriorityText(label.referenceNumber)}</div>
      <div class="barcode-subtext">${escapePriorityText(label.productName)}</div>
    </div>
  </div>`;
}

function buildDetailBlockNoBanner(label: LabelData) {
  return `<div class="code-label">
    <div class="label-top">
      <div class="logo-section">
        ${renderSmallLabelLogo(label)}
      </div>
      <div class="info-section">
        <div class="info-row"><span class="info-key">PIECES:</span> <span class="info-val">${formatLabelNum(label.pieces)}</span></div>
        <div class="info-row"><span class="info-key">ARTICLE:</span> <span class="info-val">${escapePriorityText(label.articleCode)}</span></div>
        <div class="info-row"><span class="info-key">APRX WEIGHT:</span> <span class="info-val">${formatLabelNum(label.approxWeightKg)} KGS</span></div>
      </div>
    </div>
    <div class="barcode-area">
      <img class="barcode-img" src="${label.barcodeDataUrl || `/api/barcode/${encodeURIComponent(label.referenceNumber)}`}" alt="Barcode" />
      <div class="barcode-number">${escapePriorityText(label.referenceNumber)}</div>
      <div class="barcode-subtext">${escapePriorityText(label.productName)}</div>
    </div>
  </div>`;
}

export function generateCombinedLabelsHtml(labels: LabelData[], designColor?: A4DesignColor) {
  let labelsHtml = "";
  for (const label of labels) {
    // Priority bales use the ordinary layout; only the small logo differs.
    validatePriorityLabelColor(label);
    const companyBanner = germanGoodsBaleBanner(label);
    const effectiveColor = companyBanner || label.designColor || designColor;
    const bannerUrl = effectiveColor ? getDesignBannerUrl(effectiveColor) : getHeaderImage(label.articleCode);
    const banner =
      bannerUrl && (companyBanner || label.defaultLogo !== "H&M")
        ? `<img class="a4-banner-img${companyBanner ? " a4-company-banner" : ""}" src="${bannerUrl}" alt="" />`
        : label.defaultLogo === "H&M" && (companyBanner || bannerUrl)
          ? '<div class="a4-company-wordmark">H&amp;M</div>'
          : "";
    const gapContent = `<div class="a4-preprint-gap">${banner}</div>`;

    labelsHtml += `
      <div class="a4-page">
        <div class="a4-top-half">
          ${gapContent}
          <div class="a4-top-content">
            <div class="a4-detail-left">
              ${buildDetailBlock(label)}
            </div>
            <div class="a4-name-right">
              <div class="a4-name-right-text">${escapePriorityText(label.productName)}</div>
            </div>
          </div>
        </div>
        <div class="a4-bottom-half">
          ${gapContent}
          <div class="a4-bottom-namebox">
            <div class="a4-bottom-name-text">${escapePriorityText(label.productName)}</div>
          </div>
        </div>
      </div>`;
  }
  return `<html><head><title>Stock Entry Labels - A4</title><style>
    @page { size: 210mm 297mm; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 0; }
${detailBlockCss}
${companyWordmarkCss}

    .a4-page { width: 210mm; height: 297mm; page-break-after: always; page-break-inside: avoid; break-inside: avoid; overflow: hidden; display: flex; flex-direction: column; background: #fff; }
    .a4-page:last-child { page-break-after: auto; }

    .a4-top-half { height: 148.5mm; flex-shrink: 0; overflow: hidden; display: flex; flex-direction: column; }
    .a4-preprint-gap { height: 90mm; flex-shrink: 0; overflow: hidden; padding: 6mm 6mm 10mm; }
    .a4-bottom-half .a4-preprint-gap { padding-top: 12mm; padding-bottom: 4mm; }
    .a4-company-wordmark { height: 100%; display: grid; place-items: center; color: #000; font: 900 48pt/1 Arial, Helvetica, sans-serif; }
    .a4-banner-img { width: 100%; height: 100%; object-fit: contain; display: block; }
    .a4-top-content { height: 58.5mm; flex-shrink: 0; display: flex; flex-direction: row; gap: 6mm; align-items: flex-start; padding: 0 10mm; }
    .a4-detail-left { flex-shrink: 0; width: 76mm; max-height: 58.5mm; overflow: hidden; border: 0.3mm solid #ccc; }
    .a4-name-right { flex: 1; display: flex; align-items: center; justify-content: center; overflow: hidden; height: 58.5mm; }
    .a4-name-right-text { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; text-align: center; font-weight: 900; text-transform: uppercase; letter-spacing: 1.5px; overflow: hidden; font-size: clamp(18pt, 3.5vw, 36pt); line-height: 1.15; color: #000; word-break: break-word; }

    .a4-bottom-half { height: 148.5mm; flex-shrink: 0; overflow: hidden; display: flex; flex-direction: column; }
    .a4-bottom-namebox { height: 58.5mm; width: 100%; display: flex; align-items: center; justify-content: center; padding: 0 10mm; }
    .a4-bottom-name-text { width: 100%; text-align: center; font-weight: 900; text-transform: uppercase; letter-spacing: 2px; overflow: hidden; font-size: clamp(28pt, 6vw, 56pt); line-height: 1.15; color: #000; word-break: break-word; }

    .print-note { text-align: center; font-size: 9pt; color: #666; padding: 4px; background: #fffbe6; border-bottom: 1px solid #eee; }
    @media print {
      .print-note { display: none !important; }
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      * { color: #000 !important; }
      .priority-color-box { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      .info-key, .info-val, .barcode-number, .barcode-subtext { -webkit-text-stroke: 0.3px #000; }
      .a4-name-right-text, .a4-bottom-name-text { -webkit-text-stroke: 0.7px #000; text-shadow: 0 0 0.5px #000; }
      img:not(.header-banner-img):not(.a4-banner-img):not(.barcode-img) { filter: contrast(3) brightness(0.9); image-rendering: crisp-edges; image-rendering: -webkit-optimize-contrast; }
      .header-banner-img, .a4-banner-img { filter: none; }
      .barcode-img { filter: none; image-rendering: pixelated; }
    }
  </style></head><body><div class="print-note">A4 Bale Labels. Set printer to BEST quality, max darkness. Disable "Headers and Footers".</div>${labelsHtml}</body></html>`;
}

export function generateA5LabelsHtml(labels: LabelData[]) {
  let labelsHtml = "";
  for (const label of labels) {
    // Priority bales use the ordinary layout; only the small logo differs.
    validatePriorityLabelColor(label);
    labelsHtml += `
      <div class="a5-page a5-page1">
        <div class="a5-top-content">
          <div class="a5-detail-left">
            ${buildDetailBlockNoBanner(label)}
          </div>
          <div class="a5-name-right">
            <div class="a5-name-right-text">${escapePriorityText(label.productName)}</div>
          </div>
        </div>
      </div>
      <div class="a5-page a5-page2">
        <div class="a5-bottom-namebox">
          <div class="a5-bottom-name-text">${escapePriorityText(label.productName)}</div>
        </div>
      </div>`;
  }
  return `<html><head><title>Stock Entry Labels - A5</title><style>
    @page { size: 148mm 210mm; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 0; }

    .code-label { width: 62mm; padding: 2mm 2mm; display: flex; flex-direction: column; justify-content: flex-start; gap: 1mm; background: #fff; overflow: hidden; }
    .header-banner-img { width: 100%; height: 12mm; object-fit: cover; display: block; flex-shrink: 0; }
    .info-section-row { font-size: 7pt; font-weight: 900; line-height: 1.4; white-space: nowrap; overflow: hidden; text-align: left; }
    .label-top { display: flex; justify-content: space-between; align-items: center; }
    .logo-section { flex-shrink: 0; }
    .logo-img { height: 12mm; width: auto; object-fit: contain; display: block; }
    ${companyWordmarkCss}
    ${priorityColorBoxCss(22, 12)}
    .info-section { text-align: right; font-size: 7pt; line-height: 1.4; }
    .info-key { font-weight: 900; }
    .info-val { font-weight: 900; }
    .barcode-area { text-align: center; margin-top: 1mm; flex: 1; display: flex; flex-direction: column; justify-content: center; }
    .barcode-img { width: 100%; height: 14mm; object-fit: fill; }
    .barcode-number { font-size: 11pt; font-weight: 900; font-family: Arial, Helvetica, sans-serif; margin-top: 0.5mm; letter-spacing: 1.5px; text-transform: uppercase; -webkit-text-stroke: 0.5px #000; }
    .barcode-subtext { font-size: 7pt; font-weight: 900; margin-top: 0.5mm; text-transform: uppercase; letter-spacing: 1px; line-height: 1.1; word-break: break-word; -webkit-text-stroke: 0.4px #000; }
    .a5-page { width: 148mm; height: 210mm; page-break-after: always; page-break-inside: avoid; break-inside: avoid; overflow: hidden; display: flex; flex-direction: column; background: #fff; }
    .a5-page:last-child { page-break-after: auto; }
    .a5-page1 { padding-top: 80mm; }
    .a5-page2 { padding-top: 10mm; }

    .a5-top-content { flex: none; display: flex; flex-direction: row; gap: 4mm; align-items: stretch; padding: 2mm 5mm; }
    .a5-detail-left { flex-shrink: 0; width: 62mm; border: 0.3mm solid #ccc; }
    .a5-name-right { flex: 1; display: flex; align-items: center; justify-content: center; padding: 2mm 2mm; }
    .a5-name-right-text { width: 100%; display: flex; align-items: center; justify-content: center; text-align: center; font-weight: 900; text-transform: uppercase; letter-spacing: 1.5px; font-size: clamp(14pt, 3.5vw, 26pt); line-height: 1.15; color: #000; word-break: break-word; }

    .a5-bottom-namebox { flex: 1; width: 100%; display: flex; align-items: center; justify-content: center; padding: 0 5mm; }
    .a5-bottom-name-text { width: 100%; text-align: center; font-weight: 900; text-transform: uppercase; letter-spacing: 2px; overflow: hidden; font-size: clamp(22pt, 5vw, 42pt); line-height: 1.15; color: #000; word-break: break-word; }

    .print-note { text-align: center; font-size: 9pt; color: #666; padding: 4px; background: #fffbe6; border-bottom: 1px solid #eee; }
    @media print {
      .print-note { display: none !important; }
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      * { color: #000 !important; }
      .priority-color-box { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      .info-key, .info-val, .barcode-number, .barcode-subtext { -webkit-text-stroke: 0.3px #000; }
      .a5-name-right-text, .a5-bottom-name-text { -webkit-text-stroke: 0.7px #000; text-shadow: 0 0 0.5px #000; }
      img:not(.header-banner-img):not(.a4-banner-img):not(.barcode-img) { filter: contrast(3) brightness(0.9); image-rendering: crisp-edges; image-rendering: -webkit-optimize-contrast; }
      .header-banner-img, .a4-banner-img { filter: none; }
      .barcode-img { filter: none; image-rendering: pixelated; }
    }
  </style></head><body><div class="print-note">A5 Bale Labels (preprinted paper). Select A5 paper, Portrait, 100% scale. Set BEST quality, max darkness. Disable "Headers and Footers".</div>${labelsHtml}</body></html>`;
}

export function generateStickerLabelsHtml(labels: LabelData[]) {
  let labelsHtml = "";
  for (const label of labels) {
    // Stickers stay black-on-white. Only approved palette colors get an M-W letter.
    const priorityLetter = getPriorityScanLetter(validatePriorityLabelColor(label));
    labelsHtml += `
      <div class="sticker-page">
        <div class="label">
          <div class="label-content">
            <div class="label-top">
              <div class="logo-section${priorityLetter ? " sticker-logo-with-letter" : ""}">${renderSmallLabelLogo(label, "sticker-logo", false)}${priorityLetter ? `<span class="sticker-priority-letter" data-priority-letter="${priorityLetter}" aria-label="Priority letter ${priorityLetter}">${priorityLetter}</span>` : ""}</div>
              <div class="info-section">
                <div><span class="info-label">PIECES:</span> <span class="info-value">${formatLabelNum(label.pieces)}</span></div>
                <div><span class="info-label">ARTICLE:</span> <span class="info-value">${escapePriorityText(label.articleCode)}</span></div>
                <div><span class="info-label">APRX WEIGHT:</span> <span class="info-value">${formatLabelNum(label.approxWeightKg)} KGS</span></div>
              </div>
            </div>
            <div class="ref-barcode-section">
              <img class="ref-barcode-img" src="${label.barcodeDataUrl || `/api/barcode/${encodeURIComponent(label.referenceNumber)}`}" alt="Barcode" />
              <div class="ref-barcode-number">${escapePriorityText(label.referenceNumber)}</div>
            </div>
            <div class="name-barcode-section">
              <div class="ref-bale-name">${escapePriorityText(label.productName)}</div>
            </div>
          </div>
        </div>
      </div>`;
  }
  return `<html><head><title>Sticker Labels</title><style>
    @page { size: 3in 1.97in; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 0; }
    .sticker-page { width: 3in; height: 1.97in; page-break-after: always; page-break-inside: avoid; break-inside: avoid; overflow: hidden; }
    .sticker-page:last-child { page-break-after: auto; }
    .label { width: 3in; height: 1.97in; padding: 1.5mm 3mm; display: flex; flex-direction: column; overflow: hidden; position: relative; background: #fff; }
    .label-content { position: relative; z-index: 1; display: flex; flex-direction: column; gap: 0.5mm; height: 100%; }
    .label-top { display: flex; justify-content: space-between; align-items: center; flex-shrink: 0; }
    .logo-section { flex-shrink: 0; }
    ${companyWordmarkCss}
    .sticker-logo { height: 10mm; width: auto; object-fit: contain; display: block; }
    .sticker-logo.company-label-wordmark { display: flex; }
    .sticker-logo-with-letter { display: flex; align-items: center; gap: 2mm; max-width: 37mm; }
    .sticker-logo-with-letter .sticker-logo { max-width: 25mm; min-width: 0; flex-shrink: 1; }
    .sticker-priority-letter { width: 9mm; height: 10mm; flex-shrink: 0; display: flex; align-items: center; justify-content: center; color: #000 !important; -webkit-text-fill-color: #000 !important; font: 900 24pt/1 Arial, Helvetica, sans-serif; text-align: center; white-space: nowrap; background: transparent !important; }
    .info-section { text-align: right; font-size: 7.5pt; line-height: 1.3; }
    .info-label { font-weight: 900; }
    .info-value { font-weight: 900; }
    .ref-barcode-section { text-align: center; flex: 1; display: flex; flex-direction: column; justify-content: center; }
    .ref-barcode-img { width: 100%; height: 11mm; object-fit: fill; }
    .ref-barcode-number { font-size: 12pt; font-weight: 900; font-family: Arial, Helvetica, sans-serif; margin-top: 0.3mm; letter-spacing: 2px; text-transform: uppercase; -webkit-text-stroke: 0.5px #000; }
    .name-barcode-section { text-align: center; flex-shrink: 0; }
    .ref-bale-name { font-size: 7.5pt; font-weight: 900; margin-top: 0.2mm; text-transform: uppercase; letter-spacing: 1px; line-height: 1.1; word-break: break-word; -webkit-text-stroke: 0.4px #000; }

    .print-note { text-align: center; font-size: 9pt; color: #666; padding: 4px; background: #fffbe6; border-bottom: 1px solid #eee; }
    @media print {
      .print-note { display: none !important; }
      * { color: #000 !important; }
      .info-label, .info-value, .ref-barcode-number, .ref-bale-name { -webkit-text-stroke: 0.3px #000; }
      img { filter: contrast(3) brightness(0.9); image-rendering: crisp-edges; image-rendering: -webkit-optimize-contrast; }
      .sticker-logo, .ref-barcode-img { filter: none; image-rendering: pixelated; }
    }
  </style></head><body><div class="print-note">Sticker Labels. Set printer to BEST quality, max darkness. Disable "Headers and Footers".</div>${labelsHtml}</body></html>`;
}
