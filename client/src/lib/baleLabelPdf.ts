import { prepareBaleLabelAssets } from "./baleLabelPrintWindow";
import { LABEL_PRINT_MM, type PixelPrintFormat } from "./zebraPrint";
import { createPdfExportDocument } from "./exportFile";

/** Device pixels of a measured element box, relative to its label page. */
function canvasBox(box: DOMRect, page: DOMRect, scale: number) {
  return {
    x: Math.round((box.left - page.left) * scale),
    y: Math.round((box.top - page.top) * scale),
    w: Math.round(box.width * scale),
    h: Math.round(box.height * scale),
  };
}

/** Load the print document into an offscreen frame that still has real layout. */
async function loadLabelFrame(frame: HTMLIFrameElement, html: string): Promise<Document> {
  const loaded = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Label document did not load.")), 20000);
    frame.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    frame.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Label document could not load."));
    };
  });
  frame.srcdoc = html;
  document.body.append(frame);
  await loaded;
  const doc = frame.contentDocument;
  if (!doc) throw new Error("Label document is unavailable.");
  return doc;
}

/** Raster renderers do not consistently implement object-fit. Restore each
 * loaded logo within its measured image box, preserving aspect ratio and the
 * correct panel background, including transparent cropped art. */
function restoreLogos(ctx: CanvasRenderingContext2D, page: HTMLElement, rect: DOMRect, scale: number) {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  for (const logo of Array.from(page.querySelectorAll<HTMLImageElement>(".brand-artwork"))) {
    const box = logo.getBoundingClientRect();
    if (!box.width || !box.height || !logo.naturalWidth || !logo.naturalHeight)
      throw new Error("Logo has no printable space.");
    const { x, y, w, h } = canvasBox(box, rect, scale);
    const ratio = Math.min(w / logo.naturalWidth, h / logo.naturalHeight);
    const dw = logo.naturalWidth * ratio,
      dh = logo.naturalHeight * ratio;
    ctx.fillStyle =
      logo.ownerDocument.defaultView?.getComputedStyle(logo.parentElement ?? logo).backgroundColor || "#fff";
    ctx.fillRect(x, y, w, h);
    ctx.drawImage(logo, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
}

/** Restore each barcode from its already loaded image using nearest-neighbor
 * interpolation to avoid introducing gray scan edges in the raster PDF. */
function restoreBarcodes(ctx: CanvasRenderingContext2D, page: HTMLElement, rect: DOMRect, scale: number) {
  ctx.imageSmoothingEnabled = false;
  for (const barcode of Array.from(page.querySelectorAll<HTMLImageElement>("[data-print-barcode]"))) {
    const b = barcode.getBoundingClientRect();
    if (b.width < 1 || b.height < 1) throw new Error("Barcode has no printable space.");
    const { x, y, w, h } = canvasBox(b, rect, scale);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x, y, w, h);
    ctx.drawImage(barcode, x, y, w, h);
  }
}

/** Render the very same print document in the current browser, rather than in
 * QZ's older HTML engine. Keep the frame offscreen, but with real layout. */
export async function buildBaleLabelPdf(
  html: string,
  format: PixelPrintFormat,
  assertCurrent: () => void
): Promise<string> {
  const { default: html2canvas } = await import("html2canvas-pro");
  assertCurrent();
  const { width, height } = LABEL_PRINT_MM[format];
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.style.cssText =
    "position:fixed;left:-10000px;top:0;pointer-events:none;border:0;width:" + width + "mm;height:" + height + "mm;";
  try {
    const doc = await loadLabelFrame(frame, html);
    await prepareBaleLabelAssets(doc);
    assertCurrent();
    const pages = Array.from(doc.querySelectorAll<HTMLElement>(".print-page"));
    if (!pages.length) throw new Error("No labels to print.");
    const pdf = await createPdfExportDocument({
      orientation: width > height ? "landscape" : "portrait",
      unit: "mm",
      format: [width, height],
      compress: true,
    });
    for (const [index, page] of pages.entries()) {
      assertCurrent();
      const rect = page.getBoundingClientRect();
      if (Math.abs(rect.width - (width * 96) / 25.4) > 2 || Math.abs(rect.height - (height * 96) / 25.4) > 2) {
        throw new Error("Unexpected label dimensions; use browser print fallback.");
      }
      const scale = 300 / 96;
      const canvas = await html2canvas(page, {
        scale,
        backgroundColor: "#ffffff",
        logging: false,
        useCORS: true,
        allowTaint: false,
        scrollX: 0,
        scrollY: 0,
      });
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Label image could not be rendered.");
      restoreLogos(ctx, page, rect, scale);
      restoreBarcodes(ctx, page, rect, scale);
      assertCurrent();
      if (index) pdf.addPage([width, height], width > height ? "landscape" : "portrait");
      pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, width, height, undefined, "FAST");
      canvas.width = 0;
      canvas.height = 0;
    }
    assertCurrent();
    const uri = pdf.output("datauristring");
    const comma = uri.indexOf(",");
    if (comma < 0) throw new Error("Invalid printer PDF.");
    return uri.slice(comma + 1);
  } finally {
    frame.remove();
  }
}
