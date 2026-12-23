// Extracted from ./labelHtml.ts
import { labelBannerCompanyScope } from "./labelBannerCompanyState";
import { getPriorityScanLetter, getPriorityScanLetterInk } from "@shared/priorityScanColors";

export function formatLabelNum(val: string | number): string {
  const n = typeof val === "string" ? parseFloat(val) : val;
  if (isNaN(n)) return String(val);
  return n % 1 === 0 ? n.toFixed(0) : parseFloat(n.toFixed(3)).toString();
}

export type LabelData = {
  referenceNumber: string;
  articleCode: string;
  pieces: number;
  approxWeightKg: string;
  productName: string;
  designColor?: A4DesignColor | null;
  customerLogoUrl?: string;
  /** Company wordmark, supplied by the print entry point rather than the article code. */
  defaultLogo?: "H&M";
  barcodeDataUrl?: string;
  /** Immutable assigned Priority Scan color; omitted for ordinary labels. */
  priorityColor?: string | null;
  priorityOrderId?: number | null;
  priorityNumber?: number | null;
};

/**
 * Priority colors are historic server snapshots, not today's queue colors.
 * The queue UI stores #RRGGBB; a few legacy configs use names like "Red".
 * Never inject an arbitrary string into print HTML/CSS.
 */
export const PRIORITY_NAMED_COLORS: Record<string, string> = {
  red: "#dc2626",
  blue: "#2563eb",
  green: "#16a34a",
  orange: "#f97316",
  yellow: "#eab308",
  purple: "#7c3aed",
  pink: "#db2777",
  black: "#111827",
  white: "#ffffff",
  gray: "#6b7280",
  grey: "#6b7280",
  cyan: "#0891b2",
  aqua: "#00ffff",
  navy: "#000080",
  lime: "#00ff00",
  teal: "#008080",
  magenta: "#ff00ff",
  maroon: "#800000",
  olive: "#808000",
  silver: "#c0c0c0",
  violet: "#8b5cf6",
  indigo: "#4f46e5",
  coral: "#ff7f50",
  turquoise: "#40e0d0",
  gold: "#b8860b",
  brown: "#92400e",
};

export function resolvePriorityLabelColor(value: string | null | undefined): string | null {
  if (value == null || value.trim() === "") return null;
  const color = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(color)) {
    const [, r, g, b] = color.toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return PRIORITY_NAMED_COLORS[color.toLowerCase()] || null;
}

/** Invalid saved colors are a print error, never a silently wrong bale label. */
export function validatePriorityLabelColor(label: LabelData): string | null {
  const raw = label.priorityColor;
  if (raw == null || raw.trim() === "") return null;
  const color = resolvePriorityLabelColor(raw);
  if (!color) {
    throw new Error(`Unrecognized Priority Scan label color for ${label.referenceNumber}. Printing cancelled.`);
  }
  return color;
}

export function escapePriorityText(value: string | number | null | undefined): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char] ?? char
  );
}

/**
 * Show the immutable recorded priority color as a large solid print-safe box.
 * Ordinary labels retain their original HMD logo instead.
 */
export function renderPriorityColorBox(
  label: Pick<LabelData, "referenceNumber" | "priorityColor" | "defaultLogo">,
  cssClass = "priority-color-box",
  showPaperLetter = false,
  showDefaultWordmark = true
): string {
  const color = validatePriorityLabelColor(label as LabelData);
  if (!color) return "";
  // The fixed letter belongs to the exact saved color, not a priority position.
  // Legacy colors without an M-W assignment retain the company wordmark.
  const wordmark = escapePriorityText(label.defaultLogo ?? (showDefaultWordmark ? "HMD" : ""));
  const letter = showPaperLetter ? getPriorityScanLetter(color) : null;
  const ink = letter ? getPriorityScanLetterInk(color) : "#000000";
  const content = letter
    ? `<span class="priority-color-box-letter" data-priority-letter="${letter}" style="color: ${ink} !important; -webkit-text-fill-color: ${ink} !important;">${letter}</span>`
    : wordmark
      ? `<span class="priority-color-box-text">${wordmark}</span>`
      : "";
  return `<div class="${cssClass}" style="background-color: ${color} !important; -webkit-print-color-adjust: exact; print-color-adjust: exact;" data-priority-color="${color}" role="img" aria-label="${letter ? `Priority letter ${letter}, color ${color}` : `${wordmark ? `${wordmark} ` : ""}priority color ${color}`}">${content}</div>`;
}

/**
 * Screen and print share one size per format so the browser preview matches the
 * printed label; the box replaces the small logo without growing past its area.
 */
export function priorityColorBoxCss(widthMm: number, heightMm: number): string {
  // A4=30pt in 25×14mm, A5=25pt in 22×12mm, smaller legacy boxes scale down.
  const letterPt = heightMm >= 14 ? 30 : heightMm >= 12 ? 25 : 20;
  return `.priority-color-box { width: ${widthMm}mm; height: ${heightMm}mm; border-radius: 2mm; display: flex !important; align-items: center; justify-content: center; flex-shrink: 0; overflow: hidden; box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; } .priority-color-box-text { color: #000000 !important; -webkit-text-fill-color: #000000 !important; font: 900 7pt/1 Arial, sans-serif; letter-spacing: 0.2mm; text-align: center; } .priority-color-box-letter { display: block; max-width: 100%; font: 900 ${letterPt}pt/1 Arial, Helvetica, sans-serif; text-align: center; white-space: nowrap; letter-spacing: 0; }`;
}

/** Used by legacy Pressing and Production labels to retain their ordinary HMD logo. */
export function renderLegacyPriorityLogo(label: Pick<LabelData, "referenceNumber" | "priorityColor">): string {
  return (
    renderPriorityColorBox(label) ||
    '<div class="logo-text">HMD</div><div class="logo-subtitle">INTERNATIONAL GROUP</div>'
  );
}

export const detailBlockCss = `
    .code-label { width: 76mm; height: 58.5mm; padding: 2mm 3mm; display: flex; flex-direction: column; justify-content: flex-start; gap: 1mm; background: #fff; overflow: hidden; }
    .header-banner-img { width: 100%; height: 14mm; object-fit: cover; display: block; flex-shrink: 0; }
    .info-section-row { font-size: 7.5pt; font-weight: 900; line-height: 1.4; white-space: nowrap; overflow: hidden; text-align: left; }
    .label-top { display: flex; justify-content: space-between; align-items: center; }
    .logo-section { flex-shrink: 0; }
    .logo-img { height: 14mm; width: auto; object-fit: contain; display: block; }
    ${priorityColorBoxCss(25, 14)}
    .info-section { text-align: right; font-size: 8pt; line-height: 1.4; }
    .info-key { font-weight: 900; }
    .info-val { font-weight: 900; }
    .barcode-area { text-align: center; margin-top: 1mm; flex: 1; display: flex; flex-direction: column; justify-content: center; }
    .barcode-img { width: 100%; height: 16mm; object-fit: fill; }
    .barcode-number { font-size: 13pt; font-weight: 900; font-family: Arial, Helvetica, sans-serif; margin-top: 0.5mm; letter-spacing: 2px; text-transform: uppercase; -webkit-text-stroke: 0.5px #000; }
    .barcode-subtext { font-size: 8pt; font-weight: 900; margin-top: 0.5mm; text-transform: uppercase; letter-spacing: 1px; line-height: 1.1; word-break: break-word; -webkit-text-stroke: 0.4px #000; }
    `;

// A4DesignColor is now a plain string (slug) — kept as an alias for
// backward-compatibility with existing type annotations.
export type A4DesignColor = string;

// Color-slot metadata only. Artwork is always loaded from the database.
export const A4_DESIGN_OPTIONS: { value: string; label: string; color: string; previewUrl: string }[] = [
  { value: "purple", label: "Purple (#1)", color: "#5B21B6", previewUrl: "" },
  { value: "green", label: "Green (#2)", color: "#047857", previewUrl: "" },
  { value: "gold", label: "Gold (#3)", color: "#B8860B", previewUrl: "" },
  { value: "white", label: "White (#4)", color: "#F5F5F5", previewUrl: "" },
  { value: "red", label: "HMD Intl (#5)", color: "#B91C1C", previewUrl: "" },
];

// Cache-busting timestamps for custom banner images.
// Populated by useLabelDesignColors after every successful API fetch.
// Key = slug (e.g. "purple"), value = imageUpdatedAt ms timestamp.
export let _bannerTimestamps: Record<string, number | null> = {};
let missingBanners = new Set<string>();

// In-memory base64 cache: slug → data URL. Avoids slow image fetch in print window.
export const _bannerBase64Cache: Record<string, string> = {};

let bannerScope: ReturnType<typeof labelBannerCompanyScope> | undefined;
function resetBannerCacheAfterCompanySwitch() {
  const scope = labelBannerCompanyScope();
  if (scope === bannerScope) return;
  bannerScope = scope;
  _bannerTimestamps = {};
  missingBanners = new Set();
  for (const slug of Object.keys(_bannerBase64Cache)) delete _bannerBase64Cache[slug];
}

export function getLabelBannerImageUrl(
  design: string,
  timestamp?: number | null,
  companyId = labelBannerCompanyScope().companyId
): string {
  // Scope the URL as well as the in-memory artwork; an old print window may fetch after a switch.
  const path = `/labels/hmd-${encodeURIComponent(design)}.jpg`;
  const company = companyId ? `&c=${companyId}` : "";
  return timestamp ? `${path}?t=${timestamp}&banner=v3${company}` : `${path}?banner=v3${company}`;
}

export function _getBannerNetworkUrl(design: string): string {
  return getLabelBannerImageUrl(design, _bannerTimestamps[design]);
}

export function _prefetchBanner(slug: string): void {
  resetBannerCacheAfterCompanySwitch();
  if (labelBannerCompanyScope().transitioning || missingBanners.has(slug) || _bannerBase64Cache[slug]) return;
  const scope = labelBannerCompanyScope();
  const url = _getBannerNetworkUrl(slug);
  fetch(url, { credentials: "include" })
    .then((r) => (r.ok ? r.blob() : Promise.reject()))
    .then((blob) => (blob.type.startsWith("image/") ? blob : Promise.reject()))
    .then(
      (blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        })
    )
    .then((b64) => {
      // A replaced/reverted banner may have finished its older fetch late.
      if (scope === labelBannerCompanyScope() && !missingBanners.has(slug) && _getBannerNetworkUrl(slug) === url)
        _bannerBase64Cache[slug] = b64;
    })
    .catch(() => {
      // Banner prefetch is a cache warm-up; labels fall back to the network URL.
    });
}

export function setBannerTimestamps(ts: Record<string, number | null>, missingSlugs: string[] = []) {
  resetBannerCacheAfterCompanySwitch();
  const previous = _bannerTimestamps;
  _bannerTimestamps = ts;
  missingBanners = new Set(missingSlugs);
  // Clear stale base64 cache for any slug whose timestamp changed; artwork
  // that is unchanged stays, so a refreshed colour list does not force every
  // banner to be downloaded again before the next print.
  // Do NOT eagerly prefetch here — wait until user explicitly requests print.
  for (const slug of Object.keys(_bannerBase64Cache))
    if (missingBanners.has(slug) || (ts[slug] ?? null) !== (previous[slug] ?? null)) delete _bannerBase64Cache[slug];
}

/**
 * Prefetch all banner images into the base64 cache so the print window
 * can render them instantly without a second network round-trip.
 * Call this when the user opens the print dialog or clicks Print, NOT on page load.
 */
export function prefetchBannersForPrint(): void {
  if (typeof window === "undefined") return;
  resetBannerCacheAfterCompanySwitch();
  const allSlugs = new Set([...A4_DESIGN_OPTIONS.map((o) => o.value), ...Object.keys(_bannerTimestamps)]);
  for (const slug of allSlugs) _prefetchBanner(slug);
}

export function getDesignBannerUrl(design: string): string {
  resetBannerCacheAfterCompanySwitch();
  // Known empty slots keep the printed banner area blank.
  if (labelBannerCompanyScope().transitioning || missingBanners.has(design)) return "";
  return _bannerBase64Cache[design] ?? _getBannerNetworkUrl(design);
}
