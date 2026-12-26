import { createPdfExportDocument } from "./exportFile";
import { prepareBaleLabelAssets } from "./baleLabelPrintWindow";
import { LABEL_PRINT_MM, type PixelPrintFormat } from "./zebraPrint";
import { cacheLabelArtwork, getCachedLabelArtwork } from "./baleLabelArtwork";
import { buildLabelPdfPages, buildOpaquePngLabelPdf, type LabelPdfPage, type PixelBox } from "./baleLabelRasterPdf";
import { analyzeHybridBarcode, buildHybridA4Page } from "./baleLabelHybridPdf";
import {
  encodeNativeStickerPage,
  isNativeStickerZpl,
  MAX_NATIVE_STICKER_PAGES,
  NATIVE_STICKER_DOTS,
} from "./nativeStickerZpl";
import { cacheBarcodePng, getCachedBarcodePng } from "./baleLabelBarcodeAssets";

const RASTER_DPI = 300;
const CSS_DPI = 96;
const XHTML = "http://www.w3.org/1999/xhtml";

/** Embed loaded images so the SVG image renderer never tries to fetch an
 * authenticated barcode or logo. An unreadable image aborts to manual print. */
function embeddedImage(image: HTMLImageElement): string {
  if (!image.naturalWidth || !image.naturalHeight) throw new Error("A label image is missing.");
  const source = image.currentSrc || image.src;
  // Prepared logos and generated barcodes are already self-contained, lossless
  // (or the original uploaded JPEG); don't encode their pixels a second time.
  if (/^data:image\/(?:png|jpe?g);base64,/i.test(source)) return source;
  const isLogo = image.classList.contains("brand-artwork");
  const isBarcode = image.hasAttribute("data-print-barcode");
  const cached = isLogo
    ? getCachedLabelArtwork(source, "embed")
    : isBarcode
      ? getCachedBarcodePng(source, image.naturalWidth, image.naturalHeight)
      : undefined;
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Cannot render label image.");
    ctx.drawImage(image, 0, 0);
    const png = canvas.toDataURL("image/png");
    if (isLogo) cacheLabelArtwork(source, "embed", png);
    else if (isBarcode) cacheBarcodePng(source, image.naturalWidth, image.naturalHeight, png);
    return png;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function pixelBox(page: HTMLElement, element: Element, width: number, height: number): PixelBox {
  const rect = page.getBoundingClientRect(),
    b = element.getBoundingClientRect();
  const sx = width / rect.width,
    sy = height / rect.height;
  return {
    x: Math.round((b.left - rect.left) * sx),
    y: Math.round((b.top - rect.top) * sy),
    w: Math.round(b.width * sx),
    h: Math.round(b.height * sy),
  };
}

/** The page and its styles as one self-contained SVG document. */
function labelPageSvg(page: HTMLElement, rect: DOMRect, pixelWidth: number, pixelHeight: number): string {
  const doc = page.ownerDocument;
  const wrapper = doc.createElementNS(XHTML, "div");
  wrapper.setAttribute(
    "style",
    "width:" +
      rect.width +
      "px;height:" +
      rect.height +
      "px;margin:0;padding:0;overflow:hidden;background:white;color:black;"
  );
  wrapper.className = doc.body.className;
  const css = doc.createElementNS(XHTML, "style");
  css.textContent =
    Array.from(doc.querySelectorAll("style"), (style) => style.textContent).join("\n") +
    "\n.print-page{width:" +
    rect.width +
    "px!important;height:" +
    rect.height +
    "px!important;margin:0!important;}";
  wrapper.appendChild(css);
  const clone = page.cloneNode(true) as HTMLElement;
  wrapper.appendChild(clone);
  const originals = Array.from(page.querySelectorAll<HTMLImageElement>("img"));
  const images = Array.from(clone.querySelectorAll<HTMLImageElement>("img"));
  const embedded = new Map<string, string>();
  for (const [i, image] of originals.entries()) {
    images[i].removeAttribute("srcset");
    const source = image.currentSrc || image.src;
    let data = embedded.get(source);
    if (!data) {
      data = embeddedImage(image);
      embedded.set(source, data);
    }
    images[i].setAttribute("src", data);
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    pixelWidth +
    '" height="' +
    pixelHeight +
    '" viewBox="0 0 ' +
    rect.width +
    " " +
    rect.height +
    '"><foreignObject x="0" y="0" width="' +
    rect.width +
    '" height="' +
    rect.height +
    '">' +
    new XMLSerializer().serializeToString(wrapper) +
    "</foreignObject></svg>"
  );
}

async function loadSvgImage(svg: string): Promise<HTMLImageElement> {
  const rendered = new Image();
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Label rendering timed out.")), 20000);
    rendered.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    rendered.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Label rendering failed."));
    };
    rendered.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
  return rendered;
}

/** Native Chromium layout inside a self-contained SVG, not the partial CSS
 * emulation in html2canvas. Grid, container units, fitted fonts and object-fit
 * are handled by the same browser engine as the manual print document. */
export async function rasterizeBaleLabelPage(
  page: HTMLElement,
  width: number,
  height: number,
  nativeDots?: { width: number; height: number }
): Promise<HTMLCanvasElement> {
  const rect = page.getBoundingClientRect();
  if (Math.abs(rect.width - (width * CSS_DPI) / 25.4) > 2 || Math.abs(rect.height - (height * CSS_DPI) / 25.4) > 2) {
    throw new Error("Unexpected label dimensions; use browser print fallback.");
  }
  const pixelWidth = nativeDots?.width ?? Math.round((width * RASTER_DPI) / 25.4);
  const pixelHeight = nativeDots?.height ?? Math.round((height * RASTER_DPI) / 25.4);
  const rendered = await loadSvgImage(labelPageSvg(page, rect, pixelWidth, pixelHeight));
  const canvas = document.createElement("canvas");
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;
  try {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Label canvas is unavailable.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);
    ctx.drawImage(rendered, 0, 0);
    const box = (element: Element) => pixelBox(page, element, pixelWidth, pixelHeight);
    const assertInk = (element: Element) => {
      const { x, y, w, h } = box(element);
      if (w < 1 || h < 1 || x < -1 || y < -1 || x + w > pixelWidth + 1 || y + h > pixelHeight + 1)
        throw new Error("A label field is outside the printable page.");
      const raster = ctx.getImageData(x, y, w, h).data;
      let ink = 0;
      for (let i = 0; i < raster.length; i += 4) {
        if (raster[i] < 128 && raster[i + 1] < 128 && raster[i + 2] < 128 && ++ink >= 8) return;
      }
      throw new Error("A label field rendered blank; using browser print fallback.");
    };
    // Confirm the native capture contains each essential text block. Never
    // report a blank capture as successfully submitted to a physical printer.
    for (const field of Array.from(page.querySelectorAll(".product-name, .article-code, .weight, .reference"))) {
      assertInk(field.firstElementChild ?? field);
    }
    // Keep the barcode crisp and preserve its measured quiet-zone geometry.
    ctx.imageSmoothingEnabled = false;
    for (const barcode of Array.from(page.querySelectorAll<HTMLImageElement>("[data-print-barcode]"))) {
      const { x, y, w, h } = box(barcode);
      if (w < 1 || h < 1) throw new Error("Barcode has no printable space.");
      ctx.fillStyle = "#fff";
      ctx.fillRect(x, y, w, h);
      ctx.drawImage(barcode, x, y, w, h);
      assertInk(barcode);
    }
    return canvas;
  } catch (error) {
    canvas.width = 0;
    canvas.height = 0;
    throw error;
  }
}

/** Prepare the exact same hidden document for all output formats. */
async function withPreparedPages<T>(
  html: string,
  format: PixelPrintFormat,
  assertCurrent: () => void,
  run: (pages: HTMLElement[], width: number, height: number) => Promise<T>
): Promise<T> {
  assertCurrent();
  const { width, height } = LABEL_PRINT_MM[format];
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.style.cssText =
    "position:fixed;left:-10000px;top:0;pointer-events:none;border:0;width:" + width + "mm;height:" + height + "mm;";
  try {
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
    await prepareBaleLabelAssets(doc);
    assertCurrent();
    const pages = Array.from(doc.querySelectorAll<HTMLElement>(".print-page"));
    if (!pages.length) throw new Error("No labels to print.");
    return await run(pages, width, height);
  } finally {
    frame.remove();
  }
}

async function encodeOpaqueCanvas(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Label page encoding timed out.")), 20000);
    canvas.toBlob((value) => {
      clearTimeout(timer);
      if (value) resolve(value);
      else reject(new Error("Could not encode label page."));
    }, "image/png");
  });
  return new Uint8Array(await blob.arrayBuffer());
}
async function encodeFullRaster(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const opaque = document.createElement("canvas");
  opaque.width = canvas.width;
  opaque.height = canvas.height;
  try {
    const output = opaque.getContext("2d", { alpha: false });
    if (!output) throw new Error("Label encoding canvas is unavailable.");
    output.drawImage(canvas, 0, 0);
    canvas.width = 0;
    canvas.height = 0;
    return await encodeOpaqueCanvas(opaque);
  } finally {
    opaque.width = 0;
    opaque.height = 0;
  }
}

/** Adjacent duplicate sticker pages have already been fully prepared (fonts,
 * barcode and images). Reuse only an identical DOM and physical page size. */
function isIdenticalStickerCopy(page: HTMLElement, previous: HTMLElement | undefined): boolean {
  if (!previous || !page.classList.contains("sticker-page") || !page.isEqualNode(previous)) return false;
  const currentSize = page.getBoundingClientRect();
  const previousSize = previous.getBoundingClientRect();
  return currentSize.width === previousSize.width && currentSize.height === previousSize.height;
}

async function encodeFullRasterPages(
  pages: HTMLElement[],
  width: number,
  height: number,
  assertCurrent: () => void
): Promise<Uint8Array[]> {
  const pngs: Uint8Array[] = [];
  let previous: HTMLElement | undefined;
  for (const page of pages) {
    assertCurrent();
    const last = pngs.at(-1);
    if (last && isIdenticalStickerCopy(page, previous)) {
      pngs.push(last);
      previous = page;
      continue;
    }
    const canvas = await rasterizeBaleLabelPage(page, width, height);
    try {
      assertCurrent();
      pngs.push(await encodeFullRaster(canvas));
      previous = page;
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  assertCurrent();
  return pngs;
}

/** One base64 PNG per label page, for the HMD Print Agent. Same pixels as the PDF path. */
export async function buildBaleLabelRasterPages(
  html: string,
  format: PixelPrintFormat,
  assertCurrent: () => void
): Promise<string[]> {
  return withPreparedPages(html, format, assertCurrent, async (pages, width, height) =>
    (await encodeFullRasterPages(pages, width, height, assertCurrent)).map((bytes) => {
      const parts: string[] = [];
      for (let i = 0; i < bytes.length; i += 32768) parts.push(String.fromCharCode(...bytes.subarray(i, i + 32768)));
      return btoa(parts.join(""));
    })
  );
}

async function buildFullRasterPdf(
  pages: HTMLElement[],
  width: number,
  height: number,
  assertCurrent: () => void
): Promise<string> {
  const pngs = await encodeFullRasterPages(pages, width, height, assertCurrent);
  const fastPdf = buildOpaquePngLabelPdf(pngs, width, height);
  if (fastPdf) return fastPdf;
  const orientation = width > height ? "landscape" : "portrait";
  const pdf = await createPdfExportDocument({ orientation, unit: "mm", format: [width, height], compress: true });
  for (const [index, bytes] of pngs.entries()) {
    assertCurrent();
    if (index) pdf.addPage([width, height], orientation);
    if (
      Math.abs(pdf.internal.pageSize.getWidth() - width) > 0.05 ||
      Math.abs(pdf.internal.pageSize.getHeight() - height) > 0.05
    )
      throw new Error("Invalid PDF paper size; use browser print fallback.");
    pdf.addImage(bytes, "PNG", 0, 0, width, height, undefined, "FAST");
  }
  assertCurrent();
  const uri = pdf.output("datauristring");
  const comma = uri.indexOf(",");
  if (comma < 0) throw new Error("Invalid printer PDF.");
  return uri.slice(comma + 1);
}

async function buildHybridPaperPdf(
  pages: HTMLElement[],
  width: number,
  height: number,
  assertCurrent: () => void,
  requireHybrid: boolean
): Promise<string | null> {
  const output: LabelPdfPage[] = [];
  for (const page of pages) {
    assertCurrent();
    const canvas = await rasterizeBaleLabelPage(page, width, height);
    try {
      const barcodes = page.querySelectorAll("[data-print-barcode]");
      const hybrid =
        barcodes.length === 1 && page.classList.contains("a4-page")
          ? await buildHybridA4Page(
              canvas,
              pixelBox(page, barcodes[0], canvas.width, canvas.height),
              encodeOpaqueCanvas
            )
          : null;
      assertCurrent();
      if (!hybrid && requireHybrid) return null;
      output.push(
        hybrid ?? {
          pixelWidth: canvas.width,
          pixelHeight: canvas.height,
          bars: [],
          images: [{ x: 0, y: 0, w: canvas.width, h: canvas.height, png: await encodeFullRaster(canvas) }],
        }
      );
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  assertCurrent();
  return buildLabelPdfPages(output, width, height);
}

/** Preserve the raster path by default. Qualified A4 workstations may use a
 * hybrid PDF: vector barcode, cropped native 300-DPI tiles for every other
 * pixel. Fall back before submission if any output conversion is unsupported. */
export async function buildBaleLabelPdf(
  html: string,
  format: PixelPrintFormat,
  assertCurrent: () => void,
  options: { hybridA4?: boolean; requireHybridA4?: boolean } = {}
): Promise<string> {
  return withPreparedPages(html, format, assertCurrent, async (pages, width, height) => {
    if (format === "A4" && options.hybridA4) {
      try {
        const pdf = await buildHybridPaperPdf(pages, width, height, assertCurrent, !!options.requireHybridA4);
        if (pdf) return pdf;
      } catch (error) {
        assertCurrent();
        if (options.requireHybridA4) throw error;
      }
      if (options.requireHybridA4)
        throw new Error("This A4 label cannot use the vector barcode path; no test was sent.");
    }
    return buildFullRasterPdf(pages, width, height, assertCurrent);
  });
}

/** Generate a bounded graphic-only raw ZPL batch from the exact HTML label.
 * Never send raw instructions derived from item text, URLs or user commands. */
export async function buildNativeStickerZpl(html: string, assertCurrent: () => void): Promise<string | null> {
  try {
    return await withPreparedPages(html, "sticker", assertCurrent, async (pages, width, height) => {
      if (pages.length > MAX_NATIVE_STICKER_PAGES) return null;
      const commands: string[] = [];
      let previous: HTMLElement | undefined;
      for (const page of pages) {
        assertCurrent();
        if (!page.classList.contains("sticker-page")) return null;
        const last = commands.at(-1);
        if (last && isIdenticalStickerCopy(page, previous)) {
          commands.push(last);
          previous = page;
          continue;
        }
        const canvas = await rasterizeBaleLabelPage(page, width, height, NATIVE_STICKER_DOTS);
        try {
          const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
          const barcode = page.querySelectorAll("[data-print-barcode]");
          if (
            !data ||
            barcode.length !== 1 ||
            !analyzeHybridBarcode(
              new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4),
              canvas.width,
              canvas.height,
              pixelBox(page, barcode[0], canvas.width, canvas.height)
            )
          )
            return null;
          commands.push(encodeNativeStickerPage(data, canvas.width, canvas.height));
          previous = page;
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      }
      assertCurrent();
      const batch = commands.join("");
      return isNativeStickerZpl(batch) ? batch : null;
    });
  } catch {
    assertCurrent();
    return null;
  }
}
