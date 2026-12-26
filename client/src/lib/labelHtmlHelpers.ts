// Extracted from ./labelHtml.ts
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { labelBannerCompanyScope } from "./labelBannerCompanyState";
import { getPriorityScanLetter, getPriorityScanLetterInk } from "@shared/priorityScanColors";
import { shellText } from "@/i18n/catalog/shell";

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
  /** Number of physical stickers for this bale. Paper layout and pieces are independent. */
  stickerCopies?: 1 | 2;
  designColor?: A4DesignColor | null;
  customerLogoUrl?: string;
  /** Legacy company routing marker for automatic article-to-banner selection; not printed branding. */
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
    throw new Error(shellText("shell.unrecognizedPriorityScanLabel", { referenceNumber: label.referenceNumber }));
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
 * No company wordmark is synthesized; ordinary labels use configured artwork.
 */
export function renderPriorityColorBox(
  label: Pick<LabelData, "referenceNumber" | "priorityColor">,
  cssClass = "priority-color-box",
  showPaperLetter = false
): string {
  const color = validatePriorityLabelColor(label as LabelData);
  if (!color) return "";
  // The fixed letter belongs to the exact saved color, not a priority position.
  // Legacy colors outside the fixed palette retain a plain color box.
  const letter = showPaperLetter ? getPriorityScanLetter(color) : null;
  const ink = letter ? getPriorityScanLetterInk(color) : "#000000";
  const content = letter
    ? `<span class="priority-color-box-letter" data-priority-letter="${letter}" style="color: ${ink} !important; -webkit-text-fill-color: ${ink} !important;">${letter}</span>`
    : "";
  return `<div class="${cssClass}" style="background-color: ${color} !important; -webkit-print-color-adjust: exact; print-color-adjust: exact;" data-priority-color="${color}" role="img" aria-label="${letter ? `Priority letter ${letter}, color ${color}` : `priority color ${color}`}">${content}</div>`;
}

/**
 * Screen and print share one size per format so the browser preview matches the
 * printed label; the box stays separate from the brand artwork in the detail column.
 */
export function priorityColorBoxCss(widthMm: number, heightMm: number): string {
  // A4=30pt in 25×14mm, A5=25pt in 22×12mm, smaller legacy boxes scale down.
  const letterPt = heightMm >= 14 ? 30 : heightMm >= 12 ? 25 : 20;
  return `.priority-color-box { width: ${widthMm}mm; height: ${heightMm}mm; border-radius: 2mm; display: flex !important; align-items: center; justify-content: center; flex-shrink: 0; overflow: hidden; box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; } .priority-color-box-letter { display: block; max-width: 100%; font: 900 ${letterPt}pt/1 Arial, Helvetica, sans-serif; text-align: center; white-space: nowrap; letter-spacing: 0; }`;
}

/** Legacy adapter: no forced wordmark; existing priority color marking is preserved. */
export function renderLegacyPriorityLogo(label: Pick<LabelData, "referenceNumber" | "priorityColor">): string {
  return renderPriorityColorBox(label);
}

// A4DesignColor is now a plain string (slug) — kept as an alias for
// backward-compatibility with existing type annotations.
export type A4DesignColor = string;

// Color-slot metadata only. Artwork is always loaded from the database.
export const A4_DESIGN_OPTIONS: { value: string; label: string; color: string; previewUrl: string }[] = [
  { value: "purple", label: "Purple (#1)", color: "#5B21B6", previewUrl: "" },
  { value: "green", label: "Green (#2)", color: "#047857", previewUrl: "" },
  { value: "gold", label: "Gold (#3)", color: "#B8860B", previewUrl: "" },
  { value: "white", label: "White (#4)", color: "#F5F5F5", previewUrl: "" },
  { value: "red", label: "Red (#5)", color: "#B91C1C", previewUrl: "" },
];

// Cache-busting timestamps for custom banner images.
// Populated by useLabelDesignColors after every successful API fetch.
// Key = slug (e.g. "purple"), value = imageUpdatedAt ms timestamp.
export let _bannerTimestamps: Record<string, number | null> = {};
let missingBanners = new Set<string>();
export type LabelDesignSlot = { value: string; label: string; color: string };
let designSlots: Map<string, LabelDesignSlot> | undefined;
let paletteRequest: { scope: ReturnType<typeof labelBannerCompanyScope>; promise: Promise<void> } | undefined;

// In-memory base64 cache: slug → data URL. Avoids slow image fetch in print window.
export const _bannerBase64Cache: Record<string, string> = {};

const pendingBannerFetches = new Map<
  string,
  { scope: ReturnType<typeof labelBannerCompanyScope>; url: string; promise: Promise<string | undefined> }
>();
const BANNER_CACHE_MAX_CHARS = 16 * 1024 * 1024;
const BANNER_CACHE_MAX_ENTRIES = 24;
let bannerScope: ReturnType<typeof labelBannerCompanyScope> | undefined;
function resetBannerCacheAfterCompanySwitch() {
  const scope = labelBannerCompanyScope();
  if (scope === bannerScope) return;
  bannerScope = scope;
  _bannerTimestamps = {};
  missingBanners = new Set();
  designSlots = undefined;
  paletteRequest = undefined;
  pendingBannerFetches.clear();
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

function rememberBanner(slug: string, data: string) {
  if (data.length > BANNER_CACHE_MAX_CHARS) return;
  delete _bannerBase64Cache[slug];
  _bannerBase64Cache[slug] = data;
  const keys = Object.keys(_bannerBase64Cache);
  let chars = keys.reduce((total, key) => total + _bannerBase64Cache[key].length, 0);
  while (keys.length > BANNER_CACHE_MAX_ENTRIES || chars > BANNER_CACHE_MAX_CHARS) {
    const oldest = keys.shift();
    if (oldest === undefined) break;
    chars -= _bannerBase64Cache[oldest].length;
    delete _bannerBase64Cache[oldest];
  }
}

function fetchBannerForPrint(slug: string): Promise<string | undefined> {
  resetBannerCacheAfterCompanySwitch();
  const scope = labelBannerCompanyScope();
  if (scope.transitioning || missingBanners.has(slug)) return Promise.resolve(undefined);
  const cached = _bannerBase64Cache[slug];
  if (cached) return Promise.resolve(cached);
  const url = _getBannerNetworkUrl(slug);
  const pending = pendingBannerFetches.get(slug);
  if (pending?.scope === scope && pending.url === url) return pending.promise;
  const promise = (async () => {
    try {
      const response = await fetch(url, { credentials: "include" });
      if (!response.ok) return;
      const blob = await response.blob();
      if (!blob.type.startsWith("image/") || blob.size > BANNER_CACHE_MAX_CHARS * 0.75) return;
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () =>
          typeof reader.result === "string"
            ? resolve(reader.result)
            : reject(new Error("Label artwork was not decoded."));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      // A replaced/reverted banner may have finished its older fetch late.
      if (
        scope !== labelBannerCompanyScope() ||
        scope.transitioning ||
        missingBanners.has(slug) ||
        _getBannerNetworkUrl(slug) !== url
      )
        return;
      rememberBanner(slug, b64);
      return _bannerBase64Cache[slug];
    } catch {
      // Warm-up is best effort. Real printing still loads the original URL.
      return undefined;
    }
  })();
  pendingBannerFetches.set(slug, { scope, url, promise });
  void promise.then(() => {
    if (pendingBannerFetches.get(slug)?.promise === promise) pendingBannerFetches.delete(slug);
  });
  return promise;
}

export function _prefetchBanner(slug: string): void {
  void fetchBannerForPrint(slug);
}

/** Only prefetch a versioned, known uploaded banner in the current company.
 * A stale design-query row cannot warm a replaced logo. */
export function prefetchVersionedLabelBanner(slug: string, timestamp: number): Promise<string | undefined> {
  resetBannerCacheAfterCompanySwitch();
  const scope = labelBannerCompanyScope();
  if (
    !scope.companyId ||
    scope.transitioning ||
    !Number.isFinite(timestamp) ||
    timestamp <= 0 ||
    _bannerTimestamps[slug] !== timestamp ||
    missingBanners.has(slug)
  )
    return Promise.resolve(undefined);
  return fetchBannerForPrint(slug);
}

export function currentVersionedLabelBanners(): Array<{ slug: string; timestamp: number }> {
  resetBannerCacheAfterCompanySwitch();
  if (!labelBannerCompanyScope().companyId || labelBannerCompanyScope().transitioning) return [];
  return Object.entries(_bannerTimestamps).flatMap(([slug, timestamp]) =>
    typeof timestamp === "number" && timestamp > 0 && Number.isFinite(timestamp) && !missingBanners.has(slug)
      ? [{ slug, timestamp }]
      : []
  );
}

export function isCurrentVersionedLabelBanner(slug: string, timestamp: number): boolean {
  resetBannerCacheAfterCompanySwitch();
  return (
    !labelBannerCompanyScope().transitioning &&
    !!labelBannerCompanyScope().companyId &&
    !missingBanners.has(slug) &&
    _bannerTimestamps[slug] === timestamp
  );
}

export function setBannerTimestamps(
  ts: Record<string, number | null>,
  missingSlugs: string[] = [],
  slots?: LabelDesignSlot[]
) {
  resetBannerCacheAfterCompanySwitch();
  const previous = _bannerTimestamps;
  _bannerTimestamps = ts;
  missingBanners = new Set(missingSlugs);
  designSlots = slots ? new Map(slots.map((slot) => [slot.value, slot])) : undefined;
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

export function getLabelDesignSlot(slug: string): LabelDesignSlot | undefined {
  resetBannerCacheAfterCompanySwitch();
  if (labelBannerCompanyScope().transitioning) return undefined;
  return designSlots ? designSlots.get(slug) : A4_DESIGN_OPTIONS.find((option) => option.value === slug);
}

async function refreshLabelDesignSlots(scope: ReturnType<typeof labelBannerCompanyScope>): Promise<void> {
  const response = await fetch(erpEndpoints.labelDesignColors, { credentials: "include" });
  if (!response.ok) throw new Error("Could not load label branding. Please retry printing.");
  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || scope !== labelBannerCompanyScope()) {
    throw new Error("Label branding changed while printing. Please retry.");
  }
  const slots: LabelDesignSlot[] = [];
  const timestamps: Record<string, number | null> = {};
  const missing: string[] = [];
  for (const row of rows) {
    if (!row || typeof row.slug !== "string" || typeof row.label !== "string" || typeof row.colorHex !== "string") {
      throw new Error("Invalid label branding response. Please retry.");
    }
    slots.push({ value: row.slug, label: row.label, color: row.colorHex });
    timestamps[row.slug] = row.hasCustom && typeof row.lastModified === "number" ? row.lastModified : null;
    if (!row.hasCustom) missing.push(row.slug);
  }
  setBannerTimestamps(timestamps, missing, slots);
}

/** Refresh at print time, sharing one request across simultaneous paper and
 * sticker windows. Do not reuse stale colors after artwork changes or switches. */
export async function ensureLabelDesignSlotsForPrint(): Promise<void> {
  resetBannerCacheAfterCompanySwitch();
  const scope = labelBannerCompanyScope();
  if (scope.transitioning) throw new Error("Company is changing. Please print again.");
  if (!scope.companyId) return;
  if (paletteRequest?.scope === scope) return paletteRequest.promise;
  const promise = refreshLabelDesignSlots(scope);
  paletteRequest = { scope, promise };
  try {
    await promise;
  } finally {
    if (paletteRequest?.promise === promise) paletteRequest = undefined;
  }
}

export function getDesignBannerUrl(design: string): string {
  resetBannerCacheAfterCompanySwitch();
  // Known empty slots keep the printed banner area blank.
  if (labelBannerCompanyScope().transitioning || missingBanners.has(design)) return "";
  return _bannerBase64Cache[design] ?? _getBannerNetworkUrl(design);
}
