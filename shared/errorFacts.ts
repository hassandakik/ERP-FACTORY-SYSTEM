/**
 * The records an error is about, sent next to its message as
 * `facts: [{ key: "bale", value: "B-1001" }]`. The error help panel shows each
 * one with a label in the user's language (client/src/i18n/catalog/error-help)
 * and uses some of them to offer a "take me there" button.
 */
import { isRecord } from "./typeGuards";

export const ERROR_FACT_KEYS = [
  "account",
  "amount",
  "article",
  "available",
  "bale",
  "barcode",
  "batch",
  "code",
  "company",
  "container",
  "customer",
  "date",
  "employee",
  "invoice",
  "item",
  "location",
  "name",
  "order",
  "orderNumber",
  "period",
  "proforma",
  "requested",
  "scannedAt",
  "scannedBy",
  "status",
  "supplier",
  "trip",
  "usedBy",
  "username",
  "voucher",
] as const;

export type ErrorFactKey = (typeof ERROR_FACT_KEYS)[number];

export interface ErrorFact {
  key: ErrorFactKey;
  value: string;
}

const KNOWN_KEYS: ReadonlySet<string> = new Set(ERROR_FACT_KEYS);
const MAX_FACTS = 20;
const MAX_VALUE_LENGTH = 300;

/** Facts from loose values: empty ones are left out, numbers become text. */
export function errorFacts(values: Partial<Record<ErrorFactKey, string | number | null | undefined>>): ErrorFact[] {
  return Object.entries(values).flatMap(([key, value]) => {
    const text = value === null || value === undefined ? "" : String(value).trim();
    return text ? [{ key: key as ErrorFactKey, value: text.slice(0, MAX_VALUE_LENGTH) }] : [];
  });
}

/** The well-formed facts of an error body; anything else is ignored. */
export function readErrorFacts(value: unknown): ErrorFact[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (fact): fact is ErrorFact => isRecord(fact) && KNOWN_KEYS.has(String(fact.key)) && typeof fact.value === "string"
    )
    .slice(0, MAX_FACTS);
}
