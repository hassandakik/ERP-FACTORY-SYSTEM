import { createPdfExportDocument } from "./exportFile";
import { prepareBaleLabelAssets } from "./baleLabelPrintWindow";
import { LABEL_PRINT_MM, type PixelPrintFormat } from "./zebraPrint";

/** Render the very same print document in the current browser, rather than in
 * QZ's older HTML engine. Keep the frame offscreen, but with real layout. */
async function renderBaleLabelCanvases(html: string, format: PixelPrintFormat, assertCurrent: () => void, onCanvas: (canvas: HTMLCanvasElement, index: number) => void): Promise<void> {
  const { default: html2canvas } = await import("html2canvas-pro");
  assertCurrent();
  const { width, height } = LABEL_PRINT_MM[format];
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.style.cssText = "position:fixed;left:-10000px;top:0;pointer-events:none;border:0;width:" + width + "mm;height:" + height + "mm;";
  try {
    const loaded = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Label document did not load.")), 20000);
      frame.onload = () => { clearTimeout(timer); resolve(); };
      frame.onerror = () => { clearTimeout(timer); reject(new Error("Label document could not load.")); };
    });
    frame.srcdoc = html;
    document.body.append(frame);
    await loaded;
    const doc = frame.contentDocument;
    if (!doc) throw new Error("Label document is unavailable.");
    await prepareBaleLabelAssets(doc);
    assertCurrent();
    const pages = Array.from(doc.querySelectorAll<HTMLElement>(".print-page"));
    if (!pages.length) throw new Error("No labels to print.");
    for (const [index, page] of pages.entries()) {
      assertCurrent();
      const rect = page.getBoundingClientRect();
      if (Math.abs(rect.width - width * 96 / 25.4) > 2 || Math.abs(rect.height - height * 96 / 25.4) > 2) {
        throw new Error("Unexpected label dimensions; use browser print fallback.");
      }
      const scale = 300 / 96;
      const canvas = await html2canvas(page, { scale, backgroundColor: "#ffffff", logging: false, useCORS: true, allowTaint: false, scrollX: 0, scrollY: 0 });
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Label image could not be rendered.");
      // Raster renderers do not consistently implement object-fit. Restore
      // the loaded logo within its measured image box, preserving aspect ratio
      // and the correct panel background, including transparent cropped art.
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      for (const logo of Array.from(page.querySelectorAll<HTMLImageElement>(".brand-artwork"))) {
        const box = logo.getBoundingClientRect();
        if (!box.width || !box.height || !logo.naturalWidth || !logo.naturalHeight) throw new Error("Logo has no printable space.");
        const x = Math.round((box.left - rect.left) * scale), y = Math.round((box.top - rect.top) * scale);
        const w = Math.round(box.width * scale), h = Math.round(box.height * scale);
        const ratio = Math.min(w / logo.naturalWidth, h / logo.naturalHeight);
        const dw = logo.naturalWidth * ratio, dh = logo.naturalHeight * ratio;
        ctx.fillStyle = doc.defaultView?.getComputedStyle(logo.parentElement ?? logo).backgroundColor || "#fff";
        ctx.fillRect(x, y, w, h);
        ctx.drawImage(logo, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
      }
      // Restore each barcode from its already loaded image using nearest-neighbor
      // interpolation to avoid introducing gray scan edges in the raster PDF.
      ctx.imageSmoothingEnabled = false;
      for (const barcode of Array.from(page.querySelectorAll<HTMLImageElement>("[data-print-barcode]"))) {
        const b = barcode.getBoundingClientRect();
        if (b.width < 1 || b.height < 1) throw new Error("Barcode has no printable space.");
        const x = Math.round((b.left - rect.left) * scale), y = Math.round((b.top - rect.top) * scale);
        const w = Math.round(b.width * scale), h = Math.round(b.height * scale);
        ctx.fillStyle = "#fff"; ctx.fillRect(x, y, w, h);
        ctx.drawImage(barcode, x, y, w, h);
      }
      assertCurrent();
      onCanvas(canvas, index);
      canvas.width = 0; canvas.height = 0;
    }
    assertCurrent();

  } finally { frame.remove(); }
}
 
export async function buildBaleLabelPdf(html: string, format: PixelPrintFormat, assertCurrent: () => void): Promise<string> {
  const { width, height } = LABEL_PRINT_MM[format];
  const orientation = width > height ? "landscape" : "portrait";
  const pdf = await createPdfExportDocument({ orientation, unit: "mm", format: [width, height], compress: true });
  await renderBaleLabelCanvases(html, format, assertCurrent, (canvas, index) => {
    if (index) pdf.addPage([width, height], orientation);
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, width, height, undefined, "FAST");
  });
  const uri = pdf.output("datauristring");
  const comma = uri.indexOf(",");
  if (comma < 0) throw new Error("Invalid printer PDF.");
  return uri.slice(comma + 1);
}

export async function buildBaleLabelRasterPages(html: string, format: PixelPrintFormat, assertCurrent: () => void): Promise<string[]> {
  const pages: string[] = [];
  await renderBaleLabelCanvases(html, format, assertCurrent, canvas => {
    pages.push(canvas.toDataURL("image/png").slice("data:image/png;base64,".length));
  });
  return pages;
}
