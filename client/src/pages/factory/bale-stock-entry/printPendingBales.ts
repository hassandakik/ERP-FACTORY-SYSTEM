import { routeBaleLabelJobs } from "@/lib/baleLabelPrinterRouting";
import { generateStickerLabelsHtml } from "@/lib/labelHtml";
import { isZebraMode, printRawZpl } from "@/lib/zebraPrint";
import type { FactoryPendingBale } from "@shared/schema";

type PendingPrint = Pick<FactoryPendingBale, "details"> & { referenceNumber: string };
export function pendingStickerHtml(rows: PendingPrint[]) {
  const html = generateStickerLabelsHtml(
    rows.map((row) => ({
      referenceNumber: row.referenceNumber,
      articleCode: "",
      pieces: 1,
      approxWeightKg: row.details.weightKg,
      productName: row.details.workerName ?? "",
      stickerCopies: 1,
    }))
  )
    .replace(
      "</style>",
      ".sticker-page .brand-panel,.sticker-page .article-row,.sticker-page .metadata{display:none!important}.sticker-page .branded-label{grid-template-columns:1fr}.sticker-page .label-details{grid-template-columns:1fr;grid-template-rows:minmax(0,24fr) minmax(0,52fr) minmax(0,24fr);padding:3cqw}.sticker-page .product-name{grid-row:1;grid-column:1;justify-content:center;text-align:center;font-family:Arial,sans-serif;font-size:min(var(--name-scale),7cqw);text-transform:none}.sticker-page .barcode-area{grid-row:2;grid-column:1}.sticker-page .reference{grid-row:3;grid-column:1;text-align:center}</style>"
    )
    .replaceAll('>REF <span class="reference-number">FIN', '><span class="reference-number">FIN');
  // Remove unused DOM fields, not just their visual boxes: the shared text
  // fitting pass deliberately rejects hidden fields with no printable space.
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll(".brand-panel,.article-row,.metadata").forEach((element) => element.remove());
  doc.querySelectorAll(".product-name").forEach((name) => name.setAttribute("dir", "auto"));
  return "<!DOCTYPE html>" + doc.documentElement.outerHTML;
}

export function printPendingBales(
  rows: PendingPrint[],
  preOpened?: { a4: Window | null; sticker: Window | null } | null
) {
  if (isZebraMode() && rows.every((row) => /^[ -~]{0,48}$/.test(row.details.workerName ?? ""))) {
    const zpl = rows.map(pendingStickerZpl).join("\n");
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

/** Hex-encode printable ASCII so worker names cannot become ZPL commands.
 * Unicode names use the shaped browser/assigned-printer HTML path instead. */
export function pendingStickerZpl(row: PendingPrint) {
  const worker = Array.from(
    row.details.workerName ?? "",
    (character) => "_" + character.charCodeAt(0).toString(16).padStart(2, "0")
  ).join("");
  const reference = Array.from(
    row.referenceNumber,
    (character) => "_" + character.charCodeAt(0).toString(16).padStart(2, "0")
  ).join("");
  return (
    "^XA^PW609^LL495^FO20,20^A0N,32,32^FB569,2,4,C,0^FH_^FD" +
    worker +
    "^FS^FO60,110^BY3^BCN,160,Y,N,N^FH_^FD" +
    reference +
    "^FS^XZ"
  );
}
