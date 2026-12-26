import { factoryStockText } from "@/i18n/catalog/factory-stock";
/** Check the entire prepared print document before opening the print dialog.
 * A timeout is a failure, never permission to print an incomplete barcode. */
export async function assertRefSacPrintImagesReady(
  doc: Pick<Document, "querySelectorAll">,
  expectedCount: number,
  timeoutMs = 30000
): Promise<void> {
  const images = Array.from(doc.querySelectorAll<HTMLImageElement>(".ref-sac-label .barcode img"));
  if (expectedCount < 1 || images.length !== expectedCount) {
    throw new Error(factoryStockText("factory-stock.thePrintDocumentDoes"));
  }
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.all(
        images.map(async (img) => {
          await img.decode();
          if (!img.naturalWidth || !img.naturalHeight)
            throw new Error(factoryStockText("factory-stock.aBarcodeImageIs"));
        })
      ),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(
          () => reject(new Error(factoryStockText("factory-stock.barcodeLoadingTimedOut"))),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}
