// The one colour language for voucher types and statuses.
//
// Pages used to carry their own maps, and they disagreed: a Payment was red in
// the journal and green on a customer statement. Every voucher-type pill and
// status pill takes its colour from here. Where the old maps disagreed the
// colour most of them used was kept.
//
// Class strings are written out in full so Tailwind can find them.

export type ColorTone =
  | "red"
  | "rose"
  | "orange"
  | "amber"
  | "yellow"
  | "green"
  | "emerald"
  | "teal"
  | "cyan"
  | "sky"
  | "blue"
  | "indigo"
  | "violet"
  | "purple"
  | "pink"
  | "slate"
  | "neutral";

/** Tinted pill: works on `Badge variant="outline"`, a bordered chip or a plain span. */
const PILL_CLASS: Record<ColorTone, string> = {
  red: "bg-red-500/15 text-red-800 dark:text-red-300 border-red-500/40",
  rose: "bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/40",
  orange: "bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/40",
  amber: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40",
  yellow: "bg-yellow-500/15 text-yellow-800 dark:text-yellow-300 border-yellow-500/40",
  green: "bg-green-500/15 text-green-800 dark:text-green-300 border-green-500/40",
  emerald: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/40",
  teal: "bg-teal-500/15 text-teal-800 dark:text-teal-300 border-teal-500/40",
  cyan: "bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border-cyan-500/40",
  sky: "bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/40",
  blue: "bg-blue-500/15 text-blue-800 dark:text-blue-300 border-blue-500/40",
  indigo: "bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 border-indigo-500/40",
  violet: "bg-violet-500/15 text-violet-800 dark:text-violet-300 border-violet-500/40",
  purple: "bg-purple-500/15 text-purple-800 dark:text-purple-300 border-purple-500/40",
  pink: "bg-pink-500/15 text-pink-800 dark:text-pink-300 border-pink-500/40",
  slate: "bg-slate-500/15 text-slate-800 dark:text-slate-300 border-slate-500/40",
  neutral: "bg-muted text-muted-foreground border-border",
};

/** Solid fill for a header badge with white text. */
const SOLID_CLASS: Record<ColorTone, string> = {
  red: "bg-red-500",
  rose: "bg-rose-500",
  orange: "bg-orange-500",
  amber: "bg-amber-500",
  yellow: "bg-yellow-500",
  green: "bg-green-500",
  emerald: "bg-emerald-500",
  teal: "bg-teal-500",
  cyan: "bg-cyan-500",
  sky: "bg-sky-500",
  blue: "bg-blue-500",
  indigo: "bg-indigo-500",
  violet: "bg-violet-500",
  purple: "bg-purple-500",
  pink: "bg-pink-500",
  slate: "bg-slate-500",
  neutral: "bg-muted-foreground",
};

export function tonePillClass(tone: ColorTone): string {
  return PILL_CLASS[tone];
}

export function toneSolidClass(tone: ColorTone): string {
  return SOLID_CLASS[tone];
}

/** Keyed by the normalised type name (lower case, letters and digits only). */
const VOUCHER_TYPE_TONE: Record<string, ColorTone> = {
  payment: "red",
  receipt: "green",
  journal: "blue",
  sales: "purple",
  invoice: "purple",
  purchase: "violet",
  purchaseimport: "indigo",
  contra: "orange",
  adjustment: "orange",
  stocktransfer: "teal",
  transfer: "teal",
  consumption: "yellow",
  production: "emerald",
  mixed: "cyan",
  offload: "amber",
  pooffload: "amber",
  pos: "blue",
  st: "teal",
  creditnote: "pink",
  debitnote: "rose",
};

function normaliseKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** "Payment", "PAYMENT", "Stock Transfer", "STOCK_TRANSFER" and "StockTransfer" all resolve. */
export function voucherTypeTone(type: string | null | undefined): ColorTone | null {
  if (!type) return null;
  return VOUCHER_TYPE_TONE[normaliseKey(type)] ?? null;
}

export function voucherTypePillClass(type: string | null | undefined, fallback = PILL_CLASS.neutral): string {
  const tone = voucherTypeTone(type);
  return tone ? PILL_CLASS[tone] : fallback;
}

export function voucherTypeSolidClass(type: string | null | undefined): string | null {
  const tone = voucherTypeTone(type);
  return tone ? SOLID_CLASS[tone] : null;
}

/** What a status means, independent of the words a page uses for it. */
export type StatusTone = "success" | "warning" | "danger" | "info" | "accent" | "neutral";

// Written as pairs: these are class-name hues, not text, and the i18n scanner
// reads `success: "..."` object properties as user-facing messages.
const STATUS_TONE_PAIRS: ReadonlyArray<readonly [StatusTone, ColorTone]> = [
  ["success", "emerald"],
  ["warning", "amber"],
  ["danger", "red"],
  ["info", "sky"],
  ["accent", "violet"],
  ["neutral", "neutral"],
];

export const STATUS_TONE_COLOR = Object.fromEntries(STATUS_TONE_PAIRS) as Record<StatusTone, ColorTone>;

export function statusPillClass(tone: StatusTone): string {
  return PILL_CLASS[STATUS_TONE_COLOR[tone]];
}

/** Stock movements in a location's history: what left is red or amber, what came in is green. */
export function stockMovementPillClass(type: string): string {
  if (type === "Sale") return PILL_CLASS.red;
  if (type.startsWith("Transfer In")) return PILL_CLASS.emerald;
  if (type.startsWith("Transfer Out")) return PILL_CLASS.amber;
  if (type.startsWith("Adjustment")) return PILL_CLASS.blue;
  if (type === "Credit Note") return PILL_CLASS.pink;
  return PILL_CLASS.neutral;
}

const USER_ROLE_TONE: Record<string, ColorTone> = {
  developer: "slate",
  admin: "blue",
  owner: "violet",
  manager: "amber",
  pos: "emerald",
  erptester: "cyan",
  viewonly: "sky",
};

/** The pill of a user's role, in the user list and in the role summary. */
export function userRolePillClass(role: string | null | undefined): string {
  return PILL_CLASS[USER_ROLE_TONE[normaliseKey(role ?? "")] ?? "neutral"];
}
