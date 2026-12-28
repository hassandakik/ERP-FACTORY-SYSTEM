import type { LabelRender } from "./labelHtml";
import { fitBaleLabelText } from "./baleLabelTextFit";
import { trimBaleLabelArtwork } from "./baleLabelArtwork";
import { labelBannerCompanyScope } from "./labelBannerCompanyState";
import { ensureLabelDesignSlotsForPrint } from "./labelHtmlHelpers";
import { panelsText } from "@/i18n/catalog/panels";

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
      else
        reject(
          new Error(
            img.hasAttribute("data-print-barcode")
              ? panelsText("panels.aBarcodeImageCould")
              : panelsText("panels.aLabelLogoCould")
          )
        );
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

/** Shared asset readiness and measured fitting for browser and no-popup PDF printing. */
export async function prepareBaleLabelAssets(doc: Document): Promise<void> {
  await Promise.all(Array.from(doc.images ?? [], waitForImage));
  const originalSources = new Map(Array.from(doc.images ?? [], (image) => [image, image.src] as const));
  if (typeof doc.querySelectorAll === "function") trimBaleLabelArtwork(doc);
  // Replaced image sources must also be decoded before printing.
  await Promise.all(
    Array.from(doc.images ?? [])
      .filter((image) => image.src !== originalSources.get(image))
      .map(waitForImage)
  );
  await fontsReady(doc);
  fitBaleLabelText(doc);
}

const activePrintWindows = new WeakMap<Window, symbol>();
type PrintChoice = { label: string; render: LabelRender; confirmationRequired?: boolean };
type PrintWindowOptions = {
  autoPrint?: boolean;
  reviewMode?: boolean;
  confirmationRequired?: boolean;
  alternate?: PrintChoice;
  current?: PrintChoice;
  afterPrint?: () => void;
};

function addPrintControls(
  doc: Document,
  print: () => void,
  alternate?: { label: string; action: () => void },
  confirmationRequired = false
): void {
  // The toolbar is deliberately screen-only. No button appears on any sheet.
  if (!doc.body || !doc.head) return;
  const style = doc.createElement("style");
  style.textContent =
    ".bale-print-controls{position:sticky;top:0;z-index:10;display:flex;flex-wrap:wrap;gap:8px;padding:10px;background:#f3f4f6;border-bottom:1px solid #ddd;font:600 14px Arial,sans-serif}.bale-print-controls button{appearance:none;border:0;border-radius:6px;padding:10px 16px;background:#111827;color:#fff;cursor:pointer;font:inherit}@media print{.bale-print-controls{display:none!important}}";
  doc.head.append(style);
  const toolbar = doc.createElement("nav");
  toolbar.className = "bale-print-controls";
  const button = (text: string, action: () => void) => {
    const control = doc.createElement("button");
    control.type = "button";
    control.textContent = text;
    control.addEventListener("click", action);
    toolbar.append(control);
  };
  if (confirmationRequired) {
    const warning = doc.createElement("p");
    warning.setAttribute("role", "alert");
    warning.style.cssText = "flex-basis:100%;margin:0;color:#92400e";
    warning.textContent = panelsText("panels.uncertainLabelPrintWarning");
    toolbar.append(warning);
  }
  button(panelsText("panels.printThisLabel"), print);
  if (alternate) button(alternate.label, alternate.action);
  doc.body.prepend(toolbar);
}

/** Open the window synchronously in the caller (preserving popup permissions),
 * load company branding, trim exterior banner padding, and wait for all print assets.
 * The separate-label action deliberately works in the same tab on mobile Safari. */
function prepareBaleLabelWindow(
  target: Window,
  render: LabelRender,
  onError?: (message: string) => void,
  options: PrintWindowOptions = {}
): Promise<(() => void) | null> {
  const scope = labelBannerCompanyScope();
  const generation = Symbol("label print");
  activePrintWindows.set(target, generation);
  const assertCurrent = (doc?: Document) => {
    if (
      scope !== labelBannerCompanyScope() ||
      scope.transitioning ||
      target.closed ||
      activePrintWindows.get(target) !== generation ||
      (doc && doc !== target.document)
    ) {
      throw new Error("Company or print window changed. Please retry printing.");
    }
  };
  const reportError = (error: unknown) => {
    if (activePrintWindows.get(target) !== generation) return;
    const message = error instanceof Error ? error.message : panelsText("panels.labelPrintingFailedPlease");
    onError?.(message);
    try {
      if (!target.closed && target.document?.body) target.document.body.textContent = message;
    } catch {
      // The window is no longer accessible.
    }
  };
  const run = async () => printLabelBatch({ assertCurrent, target, render, options, reportError, onError });
  return run().catch((error: unknown) => {
    reportError(error);
    return null;
  });
}

async function printLabelBatch({
  assertCurrent,
  target,
  render,
  options,
  reportError,
  onError,
}: {
  assertCurrent: (doc?: Document) => void;
  target: Window;
  render: LabelRender;
  options: PrintWindowOptions;
  reportError: (error: unknown) => void;
  onError: ((message: string) => void) | undefined;
}) {
  await ensureLabelDesignSlotsForPrint();
  assertCurrent();
  await render.prepare?.();
  assertCurrent();
  const doc = target.document;
  const html = render();
  if (doc.querySelector?.(".bale-print-controls")) doc.open();
  doc.write(html);
  doc.close();
  await prepareBaleLabelAssets(doc);
  assertCurrent(doc);
  let afterPrintPending = Boolean(options.afterPrint);
  const afterPrintHandler = () => options.afterPrint?.();
  const print = () => {
    try {
      assertCurrent(doc);
      target.focus();
      // Use one dialog at a time; a desktop browser can print the separate
      // sticker after the paper dialog closes.
      if (afterPrintPending && typeof target.addEventListener === "function") {
        afterPrintPending = false;
        target.addEventListener("afterprint", afterPrintHandler, { once: true });
      }
      target.print();
    } catch (error) {
      reportError(error);
    }
  };
  const alternate = options.alternate;
  addPrintControls(
    doc,
    print,
    alternate
      ? {
          label: alternate.label,
          action: () => {
            try {
              assertCurrent(doc);
              // document.write reuses this very tab instead of relying on a second popup.
              target.removeEventListener?.("afterprint", afterPrintHandler);
              void prepareBaleLabelWindow(target, alternate.render, onError, {
                ...(options.reviewMode
                  ? { autoPrint: false, reviewMode: true, confirmationRequired: alternate.confirmationRequired }
                  : {}),
                current: alternate,
                alternate: options.current ?? { label: panelsText("panels.printPaperLabel"), render },
              });
            } catch (error) {
              reportError(error);
            }
          },
        }
      : undefined,
    options.confirmationRequired
  );
  if (options.autoPrint !== false && !options.confirmationRequired) print();
  return print;
}

export function writeBaleLabelWindow(
  target: Window,
  render: LabelRender,
  onError?: (message: string) => void,
  options?: PrintWindowOptions
): void {
  void prepareBaleLabelWindow(target, render, onError, options);
}

/** Keep desktop's separate paper/sticker tabs while making either one sufficient
 * when a mobile browser blocks the second popup. Never open two print dialogs at once. */
export function writeBaleLabelPair(
  paperWindow: Window | null,
  stickerWindow: Window | null,
  renderPaper: LabelRender,
  renderSticker: LabelRender,
  onError?: (message: string) => void
): boolean {
  const paper = { label: panelsText("panels.printPaperLabel"), render: renderPaper };
  const sticker = { label: panelsText("panels.printSeparateSticker"), render: renderSticker };
  if (!paperWindow && !stickerWindow) return false;
  // Some browsers may return the same underlying window for two opens.
  if (paperWindow === stickerWindow) stickerWindow = null;
  let stickerReady: Promise<(() => void) | null> | null = null;
  if (paperWindow) {
    void prepareBaleLabelWindow(paperWindow, renderPaper, onError, {
      current: paper,
      alternate: sticker,
      afterPrint: stickerWindow
        ? () => {
            if (stickerReady) void stickerReady.then((print) => print?.());
          }
        : undefined,
    });
  }
  if (stickerWindow) {
    stickerReady = prepareBaleLabelWindow(stickerWindow, renderSticker, onError, {
      current: sticker,
      alternate: paper,
      autoPrint: !paperWindow,
    });
  }
  return true;
}
