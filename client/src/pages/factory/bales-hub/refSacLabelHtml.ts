import type { RefSacLabel, RefSacLabelJob } from "@shared/factoryRefSacLabels";
import { formatUsdReceipt } from "@/lib/moneyDisplay";

export function escapeRefSacText(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char] ?? char
  );
}

export function barcodeDataUrl(svg: string): string {
  // Never inject server-returned SVG markup into the document. Loading it as
  // an image data URL disables scripts and cannot break out of the attribute.
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

export function formatRefSacWeight(value: string): string {
  return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value;
}

export function formatRefSacLabelPrice(price: NonNullable<RefSacLabel["price"]>): string {
  if (price.currencyCode === "USD") return formatUsdReceipt(Number(price.sellingPrice));
  return price.sellingPrice.replace(/\.00$/, "") + " " + price.currencyCode;
}

function labelMarkup(label: RefSacLabel, includePrice: boolean): string {
  const e = escapeRefSacText;
  return `<article class="ref-sac-label" data-reference="${e(label.referenceNumber)}">
    <div class="company">${e(label.companyName)}</div>
    <div class="kind">REF SAC</div>
    <div class="product" dir="auto">${e(label.productName)}</div>
    <div class="meta"><span>${e(label.articleCode)}</span><strong>${e(formatRefSacWeight(label.weightKg))} KG</strong>${includePrice && label.price ? `<strong class="price">${e(formatRefSacLabelPrice(label.price))}</strong>` : ""}</div>
    <div class="barcode"><img src="${e(barcodeDataUrl(label.barcodeSvg))}" alt="Barcode ${e(label.referenceNumber)}"></div>
    <div class="reference">${e(label.referenceNumber)}</div>
    <div class="parent">MASTER BALE ${e(label.masterReference)}</div>
  </article>`;
}

/** One dedicated sticker per page, or ten identical labels per A4 sheet. */
export function buildRefSacLabelHtml(job: RefSacLabelJob): string {
  const sticker = job.layout === "sticker";
  const labels = job.labels.map((label) => labelMarkup(label, job.includePrice));
  const sheets: string[] = [];
  if (sticker) {
    sheets.push(...labels.map((label) => `<section class="sheet">${label}</section>`));
  } else {
    for (let i = 0; i < labels.length; i += 10) {
      sheets.push(`<section class="sheet">${labels.slice(i, i + 10).join("")}</section>`);
    }
  }
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
    <title>REF SAC labels</title><style>
    @page { size: ${sticker ? "3in 1.97in" : "A4 portrait"}; margin: ${sticker ? "0" : "10mm"}; }
    * { box-sizing: border-box; }
    html,body { margin:0; padding:0; color:#000; background:#fff; font-family:Arial,Helvetica,sans-serif; }
    .sheet { break-after:page; page-break-after:always; break-inside:avoid; page-break-inside:avoid; ${sticker ? "width:3in;height:1.97in;" : "display:grid;grid-template-columns:repeat(2,3in);gap:3mm 5mm;align-content:start;justify-content:center;"} }
    .sheet:last-child { break-after:auto;page-break-after:auto; }
    .ref-sac-label { width:3in;height:1.97in;overflow:hidden;padding:2mm 3mm;display:flex;flex-direction:column;align-items:center;text-align:center;background:white; ${sticker ? "" : "border:0.2mm solid #777;"} }
    .company { width:100%;font-size:7pt;line-height:3mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:700; }
    .kind { font-size:12pt;line-height:5mm;font-weight:900;letter-spacing:0.6mm; }
    .product { width:100%;height:8mm;line-height:4mm;font-size:10pt;font-weight:bold;overflow:hidden;overflow-wrap:anywhere; }
    .meta { width:100%;height:5mm;display:flex;align-items:center;justify-content:center;gap:2mm;font-size:8pt;white-space:nowrap;overflow:hidden; }
    .meta span { max-width:35%;overflow:hidden;text-overflow:ellipsis; }
    .meta strong { flex-shrink:0; }
    .barcode { display:flex;align-items:center;justify-content:center;width:100%;height:13mm;padding:0 2mm;flex:none; }
    .barcode img { display:block;width:100%;height:12mm;object-fit:fill; }
    .reference { font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:5mm;font-weight:900;letter-spacing:0.3mm;white-space:nowrap; }
    .parent { font-size:7pt;line-height:3mm;white-space:nowrap; }
    @media screen { body { background:#eee; } .sheet { margin:8px auto; } }
    @media print { html,body { background:white; } .sheet { margin:0; } }
    </style></head><body>${sheets.join("")}</body></html>`;
}
