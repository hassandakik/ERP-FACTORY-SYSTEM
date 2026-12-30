/**
 * The colours of every file the app makes: Excel (`XL`) and PDF (`PDF`).
 *
 * Name what a colour means, never a new shade. `brand` and its lighter shades
 * become the company's own accent colour when it saved one in Settings.
 */
const COLORS = {
  white: "FFFFFF",
  /** Text, from strong to weak. */
  ink: "172033",
  muted: "64748B",
  faint: "94A3B8",
  /** Borders, and the fill of zebra rows and quiet boxes. */
  line: "D0D7E0",
  panel: "F4F7FB",
  /** Titles and header rows, sub-headers, totals and light section rows. */
  brand: "183153",
  brandMid: "2D5F8A",
  brandTint: "BFD3EA",
  brandSoft: "E3ECF8",
  info: "1D4ED8",
  success: "15803D",
  successSoft: "D9F5E4",
  danger: "B91C1C",
  dangerSoft: "FEE2E2",
  warning: "B45309",
  warningSoft: "FEF3C7",
  /** A cell that must be noticed. */
  highlight: "F59E0B",
  /** To tell sections apart when the colours above already mean something. */
  teal: "0F766E",
  accent: "6D28D9",
  accentSoft: "EDE7F6",
} as const;

export type ReportColor = keyof typeof COLORS;

function withPrefix(prefix: string): Readonly<Record<ReportColor, string>> {
  const entries = Object.entries(COLORS).map(([name, hex]) => [name, prefix + hex]);
  return Object.fromEntries(entries) as Record<ReportColor, string>;
}

/** For ExcelJS, which wants AARRGGBB. */
export const XL = withPrefix("FF");

/** For pdfkit, canvas and printed HTML, which want #RRGGBB. */
export const PDF = withPrefix("#");

/** `strength` 1 is the colour itself, 0 is white. */
function lighten(hex: string, strength: number): string {
  const channel = (at: number) => Math.round(255 - (255 - parseInt(hex.slice(at, at + 2), 16)) * strength);
  return [0, 2, 4].map((at) => channel(at).toString(16).padStart(2, "0").toUpperCase()).join("");
}

/** WCAG relative luminance of RRGGBB: 0 is black, 1 is white. */
export function luminance(hex: string): number {
  const linear = [0, 2, 4]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/** White text needs this much darkness behind it (contrast 4.5 to 1). */
const DARK_ENOUGH = 0.183;

/**
 * What each brand colour of a printed page (`PDF`) becomes for a company's accent
 * colour (#RRGGBB). A light accent is darkened until white text can be read on it.
 * Empty for a company that kept the standard colour.
 */
export function printedBrandColors(accentColor: string): ReadonlyMap<string, string> {
  let accent = accentColor.slice(1).toUpperCase();
  if (accent === COLORS.brand) return new Map();
  while (luminance(accent) > DARK_ENOUGH) {
    const darker = [0, 2, 4].map((at) => Math.floor(parseInt(accent.slice(at, at + 2), 16) * 0.92));
    accent = darker.map((value) => value.toString(16).padStart(2, "0").toUpperCase()).join("");
  }
  const shades = Object.entries(brandShades(accent)) as [ReportColor, string][];
  return new Map(shades.map(([name, hex]) => [PDF[name], `#${hex}`]));
}

/** The brand colour and its lighter shades, worked out from a company's accent colour (RRGGBB). */
export function brandShades(accent: string): Record<"brand" | "brandMid" | "brandTint" | "brandSoft", string> {
  const brand = accent.toUpperCase();
  return { brand, brandMid: lighten(brand, 0.8), brandTint: lighten(brand, 0.3), brandSoft: lighten(brand, 0.12) };
}
