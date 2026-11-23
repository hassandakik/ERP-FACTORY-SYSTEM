// Extracted from ./proforma.ts
import { z } from "zod";
import { emptyQuery, stringIdParams, type RequestSchemas } from "../../lib/validateRequest";

const numberish = z.union([z.number(), z.string()]);

// Sent by useSupplierProfitCheckModelPart3.ts; resolveAndConsolidateItems reads
// these fields through String()/Number() and keeps its own checks.
const proformaItem = z.strictObject({
  barcode: z.string().nullable().optional(),
  code: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  itemName: z.string().nullable().optional(),
  qty: numberish.nullable().optional(),
  supplierPrice: numberish.nullable().optional(),
  weight: numberish.nullable().optional(),
});

export const saveProformaInput = {
  query: emptyQuery,
  body: z.strictObject({
    supplierId: numberish.optional(),
    reference: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
    items: z.array(proformaItem).optional(),
  }),
} satisfies RequestSchemas;

// The handler keeps its positive-integer proforma id check.
export const updateProformaItemsInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({ items: z.array(proformaItem).optional() }),
} satisfies RequestSchemas;

export class ProfitCheckInputError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}

export interface IncomingProformaItem {
  barcode?: unknown;
  code?: unknown;
  name?: unknown;
  itemName?: unknown;
  qty?: unknown;
  supplierPrice?: unknown;
  weight?: unknown;
}

export interface ConsolidatedLine {
  stockItemId: number | null;
  barcode: string;
  itemName: string;
  qty: number;
  weightPerBale: number;
  pricePerBale: number;
}

export function optionalNonNegativeNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}
