/**
 * Data minimisation for the chat assistant (audit SEC-05).
 *
 * - redactCostFields: removes cost, profit and margin figures from data shown
 *   to (or prompted for) a user without cost visibility. Works on plain objects
 *   (keys) and on the chat report shape `{ stats: [{label}], table: {headers, rows} }`
 *   (columns and stats by label).
 * - buildVendorPayload: what may leave for an external AI vendor. Secret-like
 *   values (passwords, tokens, API keys, bearer credentials) are removed from
 *   every part; e-mail addresses and phone numbers in ERP data and history are
 *   masked.
 */

const COST_KEY =
  /(cost(?!_?cent)|profit|margin|cogs|averageRate|avgRate|landed|priceGap|potentialLoss|pricingStatus|pricingIssues|^totalValue$|inventoryValue|stockValue)/i;
const COST_LABEL =
  /\b(cost|costs|cogs|profit|profits|margin|margins|gross|landed|avg\.? ?rate|average rate|stock value|total value|inventory value|valuation)\b/i;

type Json = unknown;

function isRecord(value: Json): value is Record<string, Json> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

function redactTable(table: Record<string, Json>): Record<string, Json> {
  const headers = Array.isArray(table.headers) ? table.headers : null;
  if (!headers) return redactObject(table);
  const keep = headers.map((header) => !COST_LABEL.test(String(header)));
  const rows = Array.isArray(table.rows)
    ? table.rows.map((row) =>
        Array.isArray(row) ? row.filter((_, index) => keep[index] ?? true) : redactCostFields(row)
      )
    : table.rows;
  return { ...redactObject(table), headers: headers.filter((_, index) => keep[index]), rows };
}

function redactObject(value: Record<string, Json>): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (COST_KEY.test(key)) continue;
    if (key === "table" && isRecord(entry)) out[key] = redactTable(entry);
    else if (key === "stats" && Array.isArray(entry)) {
      out[key] = entry
        .filter((stat) => !(isRecord(stat) && COST_LABEL.test(String(stat.label ?? ""))))
        .map(redactCostFields);
    } else out[key] = redactCostFields(entry);
  }
  return out;
}

/** A copy of `value` without cost, profit and margin figures. */
export function redactCostFields<T>(value: T): T {
  if (Array.isArray(value)) return value.map(redactCostFields) as T;
  if (!isRecord(value)) return value;
  return redactObject(value) as T;
}

const SECRET_ASSIGNMENT =
  /(["']?\b(?:password|passwd|pwd|secret|client[_-]?secret|token|access[_-]?token|refresh[_-]?token|api[_-]?key|apikey|private[_-]?key|session[_-]?secret|authorization|credential)s?\b["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;}]+)/gi;
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/g;
const KNOWN_TOKENS =
  /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[abpr]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g;
const EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
// International numbers (+243 81 000 0000) and local mobile numbers (0971234567).
const PHONE = /(?<![\w+])(?:\+\d[\d\s-]{7,16}\d|0[79]\d{8})(?!\w)/g;

/** Remove secret-like values from free text. */
export function redactSecretsInText(text: string): string {
  return text
    .replace(BEARER, "$1 [redacted]")
    .replace(SECRET_ASSIGNMENT, (_match, prefix: string) => `${prefix}[redacted]`)
    .replace(KNOWN_TOKENS, "[redacted]");
}

/** Mask e-mail addresses and phone numbers in free text. */
export function maskContactDetails(text: string): string {
  return text.replace(EMAIL, "[email]").replace(PHONE, "[phone]");
}

export interface VendorPayload {
  systemPrompt: string;
  conversationHistory: { role: string; content: string }[];
  userMessage: string;
}

/** The only form in which chat data is sent to an external AI vendor. */
export function buildVendorPayload(payload: VendorPayload): VendorPayload {
  return {
    systemPrompt: maskContactDetails(redactSecretsInText(payload.systemPrompt)),
    conversationHistory: payload.conversationHistory.map((message) => ({
      role: message.role,
      content: maskContactDetails(redactSecretsInText(message.content)),
    })),
    userMessage: redactSecretsInText(payload.userMessage),
  };
}
