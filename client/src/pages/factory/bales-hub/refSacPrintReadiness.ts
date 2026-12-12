/** Check the entire prepared print document before opening the print dialog.
 * A timeout is a failure, never permission to print an incomplete barcode. */
export async function assertRefSacPrintImagesReady(
  doc: Pick<Document, "querySelectorAll">,
  expectedCount: number,
  timeoutMs = 30000
): Promise<void> {
  const images = Array.from(doc.querySelectorAll<HTMLImageElement>(".ref-sac-label .barcode img"));
  if (expectedCount < 1 || images.length !== expectedCount) {
    throw new Error("The print document does not contain all prepared barcodes.");
  }
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.all(images.map(async (img) => {
        await img.decode();
        if (!img.naturalWidth || !img.naturalHeight) throw new Error("A barcode image is empty.");
      })),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error("Barcode loading timed out.")), timeoutMs);
      }),
    ]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}
