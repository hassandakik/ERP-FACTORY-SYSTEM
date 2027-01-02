import { routeBaleLabelJobs } from "@/lib/baleLabelPrinterRouting";
import { generateStickerLabelsHtml } from "@/lib/labelHtml";
import { isZebraMode, printRawZpl } from "@/lib/zebraPrint";
import type { FactoryPendingBale } from "@shared/schema";

type PendingPrint = Pick<FactoryPendingBale, "details"> & { referenceNumber: string };
export function pendingStickerHtml(rows: PendingPrint[]) {
  return generateStickerLabelsHtml(
    rows.map((row) => ({
      referenceNumber: row.referenceNumber,
      articleCode: "",
      pieces: 1,
      approxWeightKg: row.details.weightKg,
      productName: "",
      stickerCopies: 1,
    }))
  )
    .replace(
      "</style>",
      ".sticker-page .brand-panel,.sticker-page .product-name,.sticker-page .article-row,.sticker-page .metadata{display:none!important}.sticker-page .branded-label{grid-template-columns:1fr}.sticker-page .label-details{grid-template-columns:1fr;grid-template-rows:70% 30%;padding:3cqw}.sticker-page .barcode-area{grid-row:1;grid-column:1}.sticker-page .reference{grid-row:2;grid-column:1;text-align:center}</style>"
    )
    .replaceAll('>REF <span class="reference-number">FIN', '><span class="reference-number">FIN');
}

export function printPendingBales(
  rows: PendingPrint[],
  preOpened?: { a4: Window | null; sticker: Window | null } | null
) {
  if (isZebraMode()) {
    const zpl = rows
      .map((row) => "^XA^PW609^LL495^FO60,110^BY3^BCN,160,Y,N,N^FD" + row.referenceNumber + "^FS^XZ")
      .join("\n");
    let started = false;
    void printRawZpl(zpl, undefined, () => {
      started = true;
    }).catch(() =>
      routeBaleLabelJobs([{ format: "sticker", render: () => pendingStickerHtml(rows) }], {
        preOpened,
        reviewSticker: started,
      })
    );
    return;
  }
  routeBaleLabelJobs([{ format: "sticker", render: () => pendingStickerHtml(rows) }], { preOpened });
}
