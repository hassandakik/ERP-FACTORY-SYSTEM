/**
 * The look of every report the browser prints: one font, one heading, one table.
 * Labels, receipts and forms with a fixed layout keep their own.
 *
 * The brand colours are CSS variables, so the page takes the company's accent
 * colour from `brandCssVariables` without its HTML being built again.
 */
import { escapeHtml } from "./escapeHtml";
import { PDF, printedBrandColors } from "./reportColors";

const BRAND_VARIABLES = {
  brand: "--report-brand",
  brandMid: "--report-brand-mid",
  brandTint: "--report-brand-tint",
  brandSoft: "--report-brand-soft",
} as const;

const variable = (name: keyof typeof BRAND_VARIABLES) => `var(${BRAND_VARIABLES[name]}, ${PDF[name]})`;

/** The colours of a printed page, to use in its HTML and CSS. */
export const PRINT = {
  ...PDF,
  brand: variable("brand"),
  brandMid: variable("brandMid"),
  brandTint: variable("brandTint"),
  brandSoft: variable("brandSoft"),
};

/** The brand colours of a company as [CSS variable, colour]. Empty for the standard colour. */
export function brandCssVariables(accentColor: string): [string, string][] {
  const colors = printedBrandColors(accentColor);
  return Object.entries(BRAND_VARIABLES).flatMap(([name, cssVariable]) => {
    const color = colors.get(PDF[name as keyof typeof BRAND_VARIABLES]);
    return color ? [[cssVariable, color] as [string, string]] : [];
  });
}

/** Whether a page uses the shared look, and so can take a company's colour. */
export function usesPrintStyles(html: string): boolean {
  return html.includes(BRAND_VARIABLES.brand);
}

export interface ReportPrintOptions {
  landscape?: boolean;
  margin?: string;
  fontSize?: string;
}

/**
 * The style sheet of a printed report. Use `h1` or `.title`, `.subtitle`, `h2`
 * and a `table`; `.num` for figures, `.muted` for quiet text and `tfoot` or
 * `tr.total` for totals.
 */
export function reportPrintCss({ landscape, margin = "10mm", fontSize = "9pt" }: ReportPrintOptions = {}): string {
  return `
  @page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: ${margin}; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font: ${fontSize} 'Segoe UI', Tahoma, Arial, 'Noto Sans Arabic', sans-serif; color: ${PRINT.ink}; margin: 0; }
  h1, .title { font-size: 1.5em; font-weight: 700; margin: 0 0 2px; color: ${PRINT.brand}; }
  h2 { font-size: 1.2em; margin: 14px 0 4px; color: ${PRINT.brand}; }
  .subtitle { color: ${PRINT.muted}; margin-bottom: 6px; }
  .muted { color: ${PRINT.muted}; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid ${PRINT.line}; padding: 3px 5px; text-align: start; }
  th { background: ${PRINT.brand}; color: ${PRINT.white}; font-weight: 700; }
  tbody tr:nth-child(even) td { background: ${PRINT.panel}; }
  .num { text-align: end; font-variant-numeric: tabular-nums; }
  tfoot td, tbody tr.total td { background: ${PRINT.brandSoft}; font-weight: 700; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  @media screen { body { padding: 20px; } }
  @media print { button, .no-print { display: none; } }
`;
}

/** A printed report's title and the quiet lines under it. Pass plain text: it is escaped here. */
export function reportHeading(title: string, lines: readonly string[] = []): string {
  const under = lines.map((line) => `<div class="subtitle">${escapeHtml(line)}</div>`).join("");
  return `<h1>${escapeHtml(title)}</h1>${under}`;
}
