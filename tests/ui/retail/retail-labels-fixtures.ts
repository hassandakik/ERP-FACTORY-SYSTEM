/**
 * Browser print stand-ins for the Retail barcode label tests. jsdom cannot
 * decode images or open a print dialog, so the label sheet's <img> elements
 * report a decoded barcode and `window.print` records what was on the print
 * sheet at the moment it was called. Everything else is the real printer hook.
 */
import { onTestFinished, vi } from "vitest";
import type { RetailLabelData } from "@/pages/retail/retailLabels";

export interface PrintedLabel {
  brand: string;
  category: string | null;
  variant: string;
  digits: string;
  barcodeImage: boolean;
}

/** Labels currently on the hidden print sheet, in print order. */
export function printSheet(): PrintedLabel[] {
  const root = document.getElementById("retail-label-print-root");
  return Array.from(root?.querySelectorAll('[data-testid="retail-label"]') ?? []).map((label) => ({
    brand: label.querySelector(".rl-brand")?.textContent ?? "",
    category: label.querySelector(".rl-category")?.textContent ?? null,
    variant: label.querySelector(".rl-variant")?.textContent ?? "",
    digits: label.querySelector(".rl-digits")?.textContent ?? "",
    barcodeImage: (label.querySelector(".rl-code img")?.getAttribute("src") ?? "").startsWith("data:image/svg+xml"),
  }));
}

/**
 * Make images decode and record each print call's sheet. `decodeFails` makes
 * the barcode images fail instead; `printThrows` makes the automatic print fail.
 */
export function installPrintStubs(options: { decodeFails?: boolean; printThrows?: boolean } = {}) {
  const sheets: PrintedLabel[][] = [];
  // jsdom has no HTMLImageElement.decode at all; define it for this test only.
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    value: () => (options.decodeFails ? Promise.reject(new Error("decode")) : Promise.resolve()),
  });
  onTestFinished(() => {
    Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
  });
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(320);
  const print = vi.fn(() => {
    sheets.push(printSheet());
    if (options.printThrows) {
      options.printThrows = false;
      throw new Error("blocked");
    }
  });
  vi.stubGlobal("print", print);
  return {
    print,
    sheets,
    /** The browser reports its print dialog closed. */
    afterPrint: () => window.dispatchEvent(new Event("afterprint")),
  };
}

export const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>';

/** What the server returns for a label job of these items. */
export function serverLabel(variantId: number, copies: number, fields: Partial<RetailLabelData> = {}): RetailLabelData {
  return {
    variantId,
    copies,
    name: "Linen Jacket",
    category: "Jackets",
    brand: "Zara",
    color: "Black",
    size: "M",
    barcode: "200000000" + variantId,
    sellingPrice: 40,
    barcodeSvg: SVG,
    ...fields,
  };
}
