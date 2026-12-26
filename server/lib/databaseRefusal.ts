/**
 * Says which value a database refusal is about, without passing on SQL text or
 * constraint names. PostgreSQL's detail for a duplicate reads
 *   Key (company_id, reference_number)=(3, B-1001) already exists.
 * Only columns listed here are shown; the rest (ids, tokens, hashes) stay out.
 */
import { errorFacts, type ErrorFact, type ErrorFactKey } from "@shared/errorFacts";

const SHOWN_COLUMNS: Readonly<Record<string, readonly [label: string, fact: ErrorFactKey]>> = {
  account_code: ["account code", "code"],
  article_code: ["article code", "article"],
  bale_code: ["bale code", "bale"],
  bale_reference: ["bale reference", "bale"],
  barcode: ["barcode", "barcode"],
  batch_code: ["batch code", "batch"],
  batch_number: ["batch number", "batch"],
  code: ["code", "code"],
  container_name: ["container name", "container"],
  container_number: ["container number", "container"],
  employee_code: ["employee code", "employee"],
  invoice_number: ["invoice number", "invoice"],
  item_code: ["item code", "item"],
  name: ["name", "name"],
  order_number: ["order number", "orderNumber"],
  po_number: ["purchase order number", "orderNumber"],
  product_name: ["product name", "item"],
  proforma_number: ["proforma number", "proforma"],
  ref_number: ["reference number", "code"],
  reference_number: ["reference number", "bale"],
  scan_date: ["date", "date"],
  trip_number: ["trip number", "trip"],
  username: ["username", "username"],
  voucher_number: ["voucher number", "voucher"],
};

export interface DatabaseRefusal {
  message: string;
  facts: ErrorFact[];
}

/** `lower(btrim(name))` and `(name)::text` name the same column as `name`. */
function columnName(expression: string): string {
  const names = expression.match(/[a-z_][a-z0-9_]*/gi) ?? [];
  return names.find((name) => name in SHOWN_COLUMNS) ?? "";
}

const KEY_START = "Key (";

/** The columns and values of a detail line, or null when a value holds a comma and they cannot be paired. */
function keyValues(detail: unknown): [column: string, value: string][] | null {
  // Found by position: the values come from users, and a pattern could be made to run slowly on them.
  if (typeof detail !== "string" || !detail.startsWith(KEY_START)) return null;
  const middle = detail.indexOf(")=(");
  const end = detail.lastIndexOf(") ");
  if (middle < 0 || end < middle + 3) return null;
  const columns = detail.slice(KEY_START.length, middle).split(", ");
  const values = detail.slice(middle + 3, end).split(", ");
  if (columns.length !== values.length) return null;
  return columns.map((column, index) => [column, values[index] ?? ""]);
}

export function duplicateRefusal(detail: unknown): DatabaseRefusal | null {
  const shown = (keyValues(detail) ?? []).flatMap(([expression, value]) => {
    const column = SHOWN_COLUMNS[columnName(expression)];
    return column && value ? [{ label: column[0], fact: column[1], value }] : [];
  });
  if (shown.length === 0) return null;
  const same = shown.map(({ label, value }) => `${label} "${value}"`).join(" and ");
  return {
    message: `A record with the same ${same} already exists.`,
    facts: errorFacts(Object.fromEntries(shown.map(({ fact, value }) => [fact, value]))),
  };
}

const readable = (identifier: string) => identifier.replace(/_id$/, "").replaceAll("_", " ");

/** A delete refused because other records use this one, or a link to a record that does not exist. */
export function linkRefusal(detail: unknown): DatabaseRefusal | null {
  if (typeof detail !== "string") return null;
  const usedBy = /is still referenced from table "([a-z0-9_]+)"/.exec(detail)?.[1];
  if (usedBy) {
    return { message: `This record is still used in ${readable(usedBy)}. Remove it there first.`, facts: [] };
  }
  const missing = /^Key \(([a-z0-9_, ]+)\)=.* is not present in table/.exec(detail)?.[1];
  const column = missing?.split(", ").find((name) => name !== "company_id");
  return column ? { message: `The selected ${readable(column)} no longer exists.`, facts: [] } : null;
}

export function requiredColumnRefusal(column: unknown): DatabaseRefusal | null {
  if (typeof column !== "string" || !/^[a-z0-9_]+$/.test(column) || column === "company_id") return null;
  return { message: `A required value is missing: ${readable(column)}.`, facts: [] };
}
