// Extracted from server/routes/supplier-profit-check/po-overrides.ts
import { pool } from "../../db";
import { getProfitCheckSupplierScope } from "./supplier-scope";
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

const numberish = z.union([z.number(), z.string()]);

/** normalizeNullablePrice: null or "" resets, otherwise Number() must be positive. */
const nullablePrice = numberish.nullable().optional();

// Sent by useSupplierProfitCheckOverrides.ts. Omitted prices keep their
// previous value, so poPrice/avgPrice stay optional (absent, not undefined).
export const bulkOverridesInput = {
  query: emptyQuery,
  body: z.strictObject({
    supplierId: numberish.optional(),
    overrides: z
      .array(z.strictObject({ stockItemId: numberish.optional(), poPrice: nullablePrice, avgPrice: nullablePrice }))
      .optional(),
  }),
} satisfies RequestSchemas;

// Sent by useSupplierProfitCheckState.ts and useSupplierProfitCheckSafeModel.tsx.
export const overrideInput = {
  query: emptyQuery,
  body: z.strictObject({
    supplierId: numberish.optional(),
    stockItemId: numberish.optional(),
    poPrice: nullablePrice,
    avgPrice: nullablePrice,
  }),
} satisfies RequestSchemas;

export function normalizeNullablePrice(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error("Price must be greater than zero or null");
  return number;
}

export async function supplierBelongsToCompany(supplierId: number, companyId: number): Promise<boolean> {
  return Boolean(await getProfitCheckSupplierScope(supplierId, companyId));
}

export async function stockItemBelongsToCompany(stockItemId: number, companyId: number): Promise<boolean> {
  const result = await pool.query(
    `SELECT id FROM stock_items WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL`,
    [stockItemId, companyId]
  );
  return result.rows.length > 0;
}

export interface BulkOverrideRow {
  stockItemId: number;
  hasPoPrice: boolean;
  hasAvgPrice: boolean;
  poPrice: number | null;
  avgPrice: number | null;
}

// Writing override prices changes every user's profit-check result, so only
// managers and above may do it (Developer is always admitted by requireRole).
export const OVERRIDE_WRITER_ROLES = ["Admin", "Developer", "Owner", "Manager"];
