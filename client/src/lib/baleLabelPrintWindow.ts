import { fitBaleLabelText } from "./baleLabelTextFit";
import { labelBannerCompanyScope } from "./labelBannerCompanyState";
import { ensureLabelDesignSlotsForPrint } from "./labelHtmlHelpers";

const IMAGE_WAIT_MS = 20_000;

function waitForImage(img: HTMLImageElement): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (success: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      img.removeEventListener("load", loaded);
      img.removeEventListener("error", failed);
      if (success) resolve();
      else reject(new Error(img.hasAttribute("data-print-barcode")
        ? "A barcode image could not be loaded. Printing cancelled; please retry."
        : "A label logo could not be loaded. Printing cancelled; please retry."));
    };
    const loaded = () => finish(img.naturalWidth > 0);
    const failed = () => finish(false);
    const timer = setTimeout(failed, IMAGE_WAIT_MS);
    img.addEventListener("load", loaded);
    img.addEventListener("error", failed);
    if (img.complete) loaded();
  });
}

async function fontsReady(doc: Document): Promise<void> {
  if (!doc.fonts) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      doc.fonts.ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Label fonts failed to load. Please retry.")), IMAGE_WAIT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Open the window synchronously in the caller (preserving popup permissions),
 * load company branding on demand, then render and wait for all print assets.
 * A failed barcode/logo never silently produces an incomplete physical label. */
export function writeBaleLabelWindow(
  target: Window,
  render: () => string,
  onError?: (message: string) => void
): void {
  const scope = labelBannerCompanyScope();
  const run = async () => {
    await ensureLabelDesignSlotsForPrint();
    if (scope !== labelBannerCompanyScope() || scope.transitioning || target.closed) {
      throw new Error("Company or print window changed. Please retry printing.");
    }
    target.document.write(render());
    target.document.close();
    target.focus();
    await Promise.all(Array.from(target.document.images ?? [], waitForImage));
    await fontsReady(target.document);
    if (scope !== labelBannerCompanyScope() || target.closed) {
      throw new Error("Company or print window changed. Please retry printing.");
    }
    fitBaleLabelText(target.document);
    target.print();
  };
  void run().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Label printing failed. Please retry.";
    onError?.(message);
    if (!target.closed && target.document.body) {
      // No unsafe interpolated HTML; the error is visible even without a toast.
      target.document.body.textContent = message;
    }
  });
}
