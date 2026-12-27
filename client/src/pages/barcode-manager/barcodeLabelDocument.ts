import { barcodeManagerText } from "@/i18n/catalog/barcode-manager";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
// Extracted from ./useBarcodeManagerState.ts
export interface PendingBarcode {
  id: number;
  companyId: number;
  barcode: string;
  category: string | null;
  grade: string | null;
  origin: string | null;
  printed: boolean;
  used: boolean;
  createdAt: string;
}

export function barcodeLabelDocument(toPrint: PendingBarcode[]) {
  return `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${barcodeManagerText("barcode-manager.barcodeLabels")}</title>
        ${labelStyles}
      </head>
      <body>
        ${toPrint
          .map(
            (b) => `
          <div class="label">
            <img class="barcode-img" src="${erpEndpoints.barcode(b.barcode)}" alt="${b.barcode}" />
            <div class="barcode-text">${b.barcode}</div>
            ${b.category || b.grade || b.origin ? `<div class="barcode-info">${[b.category, b.grade, b.origin].filter(Boolean).join(" | ")}</div>` : ""}
          </div>
        `
          )
          .join("")}
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 500);
          };
        </script>
      </body>
      </html>
    `;
}

const labelStyles = `<style>
          @page {
            margin: 0;
            size: 100mm 75mm;
          }
          * {
            box-sizing: border-box;
          }
          body {
            font-family: Arial, sans-serif;
            margin: 0;
            padding: 0;
          }
          .label {
            width: 100mm;
            height: 75mm;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            page-break-after: always;
            text-align: center;
            padding: 5mm;
          }
          .label:last-child {
            page-break-after: auto;
          }
          .barcode-img {
            width: 80mm;
            height: auto;
            max-height: 35mm;
          }
          .barcode-text {
            font-size: 24px;
            font-weight: bold;
            margin-top: 4mm;
            font-family: monospace;
          }
          .barcode-info {
            font-size: 14px;
            color: #666;
            margin-top: 2mm;
          }
          @media print {
            body {
              width: 100mm;
            }
            .label {
              width: 100mm;
              height: 75mm;
            }
          }
        </style>`;
