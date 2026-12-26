import type { RefSacLabelJob } from "@shared/factoryRefSacLabels";
import { formatRefSacLabelPrice, formatRefSacWeight } from "./refSacLabelHtml";
import { factoryStockText } from "@/i18n/catalog/factory-stock";

/** ZPL fields use hex escapes for every UTF-8 byte, so a catalog name cannot
 * inject printer commands via ^, ~, underscore or control characters. */
export function refSacZplField(value: string): string {
  return Array.from(new TextEncoder().encode(value), (byte) => "_" + byte.toString(16).padStart(2, "0")).join("");
}

export function buildRefSacZpl(job: RefSacLabelJob): string {
  if (job.layout !== "sticker") throw new Error(factoryStockText("factory-stock.zebraDirectPrintingRequires"));
  const field = refSacZplField;
  return job.labels
    .map((label) =>
      [
        "^XA",
        "^CI28",
        "^MD30",
        "^PR3",
        "^PW609",
        "^LL400",
        "^LH0,0",
        "^FO20,10^A0N,20,20^FB569,1,0,C^FH_^FD" + field(label.companyName.slice(0, 48)) + "^FS",
        "^FO20,38^A0N,36,36^FB569,1,0,C^FDREF SAC^FS",
        "^FO20,80^A0N,26,26^FB569,2,0,C^FH_^FD" + field(label.productName.slice(0, 44)) + "^FS",
        "^FO20,137^A0N,20,20^FB569,1,0,C^FH_^FD" +
          field(
            factoryStockText("factory-stock.kg5", {
              articleCode: String(label.articleCode.slice(0, 16)),
              weightKg: String(formatRefSacWeight(label.weightKg)),
              value: String(job.includePrice && label.price ? " | " + formatRefSacLabelPrice(label.price) : ""),
            })
          ) +
          "^FS",
        "^FO45,178^BY2,3,100^BCN,100,N,N,N^FH_^FD" + field(label.referenceNumber) + "^FS",
        "^FO20,292^A0N,32,32^FB569,1,0,C^FH_^FD" + field(label.referenceNumber) + "^FS",
        "^FO20,342^A0N,20,20^FB569,1,0,C^FH_^FD" +
          field(factoryStockText("factory-stock.masterBale2", { masterReference: String(label.masterReference) })) +
          "^FS",
        "^XZ",
      ].join("\n")
    )
    .join("\n");
}
