import { brandCssVariables, usesPrintStyles } from "@shared/printStyles";
import { optionalSpecializedExcelAppearance } from "@/lib/excelAppearanceClient";

/** Printing never waits longer than this for the company's colour. */
const LONGEST_WAIT_MS = 1500;

/**
 * Gives a report page that uses the shared print styles the company's accent
 * colour. Null for any other page (labels, receipts), which can print at once.
 */
export function applyPrintAccent(win: Window, html: string): Promise<void> | null {
  if (!usesPrintStyles(html)) return null;
  const colored = optionalSpecializedExcelAppearance().then((appearance) => {
    if (!appearance || win.closed) return;
    for (const [name, color] of brandCssVariables(appearance.accentColor)) {
      win.document.documentElement.style.setProperty(name, color);
    }
  });
  return Promise.race([colored, new Promise<void>((resolve) => setTimeout(resolve, LONGEST_WAIT_MS))]);
}
