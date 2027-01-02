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
      productName: row.details.productName,
      stickerCopies: 1,
    }))
  )
    .replace(
      "</style>",
      ".sticker-page .brand-panel,.sticker-page .article-row,.sticker-page .metadata{display:none!important}.sticker-page .branded-label{grid-template-columns:1fr}.sticker-page .label-details{grid-template-columns:1fr;grid-template-rows:minmax(0,25fr) minmax(0,18fr) minmax(0,39fr) minmax(0,18fr);padding:3cqw}.sticker-page .product-name{grid-row:1;grid-column:1;justify-content:center;text-align:center;font-family:Arial,sans-serif;font-size:min(var(--name-scale),7cqw);text-transform:none}.sticker-page .pending-worker-name{grid-row:2;font-size:5.5cqw}.sticker-page .barcode-area{grid-row:3;grid-column:1}.sticker-page .reference{grid-row:4;grid-column:1;text-align:center}</style>"
    )
    .replaceAll('>REF <span class="reference-number">FIN', '><span class="reference-number">FIN');
  // Remove unused DOM fields, not just their visual boxes: the shared text
  // fitting pass deliberately rejects hidden fields with no printable space.
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll(".brand-panel,.article-row,.metadata").forEach((element) => element.remove());
  doc.querySelectorAll(".product-name").forEach((name, index) => {
    name.setAttribute("dir", "auto");
    const worker = rows[index]?.details.workerName;
    if (!worker) return;
    const field = doc.createElement("div");
    field.className = "product-name pending-worker-name";
    field.setAttribute("dir", "auto");
    field.setAttribute("data-fit-text", "");
    const text = doc.createElement("span");
    text.textContent = worker;
    field.append(text);
    name.after(field);
  });
  return "<!DOCTYPE html>" + doc.documentElement.outerHTML;
}

export function printPendingBales(
  rows: PendingPrint[],
  preOpened?: { a4: Window | null; sticker: Window | null } | null
) {
  if (
    isZebraMode() &&
    rows.every((row) =>
      [row.details.productName, row.details.workerName ?? ""].every((name) => /^[ -~]{0,48}$/.test(name))
    )
  ) {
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

/** Hex-encode printable ASCII so names cannot become ZPL commands.
 * Unicode names use the shaped browser/assigned-printer HTML path instead. */
function zplText(value: string) {
  return Array.from(value, (character) => "_" + character.charCodeAt(0).toString(16).padStart(2, "0")).join("");
}

export function pendingStickerZpl(row: PendingPrint) {
  return (
    "^XA^PW609^LL495^FO20,20^A0N,30,20^FB569,2,4,C,0^FH_^FD" +
    zplText(row.details.productName) +
    "^FS^FO20,92^A0N,27,20^FB569,2,4,C,0^FH_^FD" +
    zplText(row.details.workerName ?? "") +
    "^FS^FO60,165^BY3^BCN,160,Y,N,N^FH_^FD" +
    zplText(row.referenceNumber) +
    "^FS^XZ"
  );
}
