import type { DbTransaction } from "../../db";
import { supplierProformaLines } from "@shared/schema";
import { parseMoneyInput } from "../../lib/money";
import { z } from "zod";
import { emptyQuery, stringParam, type RequestSchemas } from "../../lib/validateRequest";

const lineValue = z.union([z.string(), z.number()]).nullable().optional();

// Ids stay strings: the handler parses them with parseId and answers its own 400s.
// Line values go through String()/parseInt()/sanitizeDecimal().
export const createProformaInput = {
  params: z.strictObject({ supplierId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    reference: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
    destinationCompanyId: z.union([z.number(), z.string()]).nullable().optional(),
    lines: z
      .array(
        z.strictObject({
          barcode: lineValue,
          itemName: lineValue,
          qty: lineValue,
          weightPerBale: lineValue,
          pricePerBale: lineValue,
        })
      )
      .nullable()
      .optional(),
  }),
} satisfies RequestSchemas;

/**
 * Parse a human-entered decimal value from Excel into a PostgreSQL-safe decimal string.
 * Accepts: optional leading sign, digit groups separated by commas (thousands), optional
 * decimal point with fractional digits, optional currency prefix/suffix, and surrounding
 * whitespace.  Everything else (text, "N/A", scientific notation, etc.) returns "0".
 */
export function sanitizeDecimal(v: unknown): string {
  const raw = String(v ?? "").trim();
  // Strip leading/trailing currency symbols and whitespace
  const leading = raw.replace(/^[^0-9\-(]+/, "");
  // Trailing currency text is trimmed with a scan, not an end-anchored regex,
  // so a long non-numeric tail cannot make the match quadratic.
  let end = leading.length;
  while (end > 0 && !/[0-9.]/.test(leading[end - 1])) end -= 1;
  const stripped = leading.slice(0, end);
  // Remove thousands commas: only valid when pattern is NNN,NNN,...
  const noCommas = stripped.replace(/,(?=\d{3}(?:[,.]|$))/g, "");
  // Must match: optional minus, digits, optional .digits — nothing else
  if (!/^-?\d+(\.\d+)?$/.test(noCommas)) return "0";
  const n = parseMoneyInput(noCommas)?.toNumber() ?? NaN;
  if (!isFinite(n)) return "0";
  return n.toFixed(6).replace(/\.?0+$/, "") || "0";
}

/**
 * Insert proforma lines in chunks inside a single transaction so partial imports
 * never leave orphan rows when a later chunk fails.
 */
export async function batchInsertProformaLines(
  rows: {
    proformaId: number;
    barcode: string;
    itemName: string;
    qty: number;
    weightPerBale: string;
    pricePerBale: string;
  }[],
  tx: DbTransaction
) {
  // Each row has 6 columns → 6 params; PostgreSQL limit is 65535.
  // 200 rows × 6 = 1200 params — well within limits.
  const CHUNK = 200;
  for (let i = 0; i < rows.length; i += CHUNK) {
    await tx.insert(supplierProformaLines).values(rows.slice(i, i + CHUNK));
  }
}
