import { brandCssVariables, usesPrintStyles } from "@shared/printStyles";
import { documentHeading } from "@shared/universal-excel/appearanceSettings";
import { fetchExcelAppearance } from "@/lib/excelAppearanceClient";

/** Printing never waits longer than this for the company's design. */
const LONGEST_WAIT_MS = 1500;

export interface PageBrand {
  heading: string;
  /** [CSS variable, colour] of the brand colours. Empty for the standard colour. */
  variables: [string, string][];
}

/** The company's name and colours for a page made with the shared print styles. Null when they do not arrive in time. */
export function loadPageBrand(): Promise<PageBrand | null> {
  const brand = fetchExcelAppearance().then(
    ({ appearance, companyName }): PageBrand => ({
      heading: documentHeading(companyName, appearance),
      variables: brandCssVariables(appearance.accentColor),
    }),
    () => null
  );
  return Promise.race([brand, new Promise<null>((resolve) => setTimeout(() => resolve(null), LONGEST_WAIT_MS))]);
}

/**
 * Gives a report page that uses the shared print styles the company's accent
 * colour. Null for any other page (labels, receipts), which can print at once.
 */
export function applyPrintAccent(win: Window, html: string): Promise<void> | null {
  if (!usesPrintStyles(html)) return null;
  return loadPageBrand().then((design) => {
    if (!design || win.closed) return;
    for (const [name, color] of design.variables) win.document.documentElement.style.setProperty(name, color);
  });
}
