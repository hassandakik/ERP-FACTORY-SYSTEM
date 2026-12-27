import { z } from "zod";

/** Editable pending-barcode fields; anything else in the body (id, companyId, createdAt) is dropped. */
export const pendingBarcodePatchSchema = z.object({
  barcode: z.string().min(1).max(100).optional(),
  category: z.string().nullable().optional(),
  grade: z.string().nullable().optional(),
  origin: z.string().nullable().optional(),
  printed: z.boolean().optional(),
  used: z.boolean().optional(),
});

const INACTIVE_CELL_VALUES = new Set(["false", "no", "n", "0", "inactive"]);

/**
 * An imported "active" cell: blank means "not given" (undefined) so the existing
 * or default value stands; only an explicit false-like value deactivates.
 */
export function parseActiveCell(value: unknown): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const text = String(value).trim().toLowerCase();
  if (!text) return undefined;
  return !INACTIVE_CELL_VALUES.has(text);
}
