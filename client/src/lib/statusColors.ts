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
  red: "bg-tone-red/15 text-tone-red-ink border-tone-red/40",
  rose: "bg-tone-rose/15 text-tone-rose-ink border-tone-rose/40",
  orange: "bg-tone-orange/15 text-tone-orange-ink border-tone-orange/40",
  amber: "bg-tone-amber/15 text-tone-amber-ink border-tone-amber/40",
  yellow: "bg-tone-yellow/15 text-tone-yellow-ink border-tone-yellow/40",
  green: "bg-tone-green/15 text-tone-green-ink border-tone-green/40",
  emerald: "bg-tone-emerald/15 text-tone-emerald-ink border-tone-emerald/40",
  teal: "bg-tone-teal/15 text-tone-teal-ink border-tone-teal/40",
  cyan: "bg-tone-cyan/15 text-tone-cyan-ink border-tone-cyan/40",
  sky: "bg-tone-sky/15 text-tone-sky-ink border-tone-sky/40",
  blue: "bg-tone-blue/15 text-tone-blue-ink border-tone-blue/40",
  indigo: "bg-tone-indigo/15 text-tone-indigo-ink border-tone-indigo/40",
  violet: "bg-tone-violet/15 text-tone-violet-ink border-tone-violet/40",
  purple: "bg-tone-purple/15 text-tone-purple-ink border-tone-purple/40",
  pink: "bg-tone-pink/15 text-tone-pink-ink border-tone-pink/40",
  slate: "bg-tone-slate/15 text-tone-slate-ink border-tone-slate/40",
  neutral: "bg-muted text-muted-foreground border-border",
};

/** Solid fill for a header badge with white text. */
const SOLID_CLASS: Record<ColorTone, string> = {
  red: "bg-tone-red",
  rose: "bg-tone-rose",
  orange: "bg-tone-orange",
  amber: "bg-tone-amber",
  yellow: "bg-tone-yellow",
  green: "bg-tone-green",
  emerald: "bg-tone-emerald",
  teal: "bg-tone-teal",
  cyan: "bg-tone-cyan",
  sky: "bg-tone-sky",
  blue: "bg-tone-blue",
  indigo: "bg-tone-indigo",
  violet: "bg-tone-violet",
  purple: "bg-tone-purple",
  pink: "bg-tone-pink",
  slate: "bg-tone-slate",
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
