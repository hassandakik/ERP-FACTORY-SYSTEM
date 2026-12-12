import { z } from "zod";
import type { POImportDraft } from "./poImportShared";

// This is a local review schema, not an import authorization or server validation.
const text = z.string().max(2000);
const amount = z.union([z.string().max(64), z.number().finite()]);
const line = z.object({
  poNumber: text, supplierCode: text.optional(), barcode: text.nullish(),
  stockItemId: z.number().int().positive().nullish(), itemName: text,
  quantity: amount, rate: amount, lineTotal: amount,
  currency: text.optional(), currencyExplicit: z.boolean().optional(),
}).passthrough();
const charges = z.object({
  freight: amount, surcharge: amount, fumigation: amount, discount: amount, documentCharges: amount,
}).passthrough();
const container = z.object({
  containerNumber: text, supplierCode: text.optional(),
  itemsCount: z.number().int().nonnegative(), posCount: z.number().int().nonnegative(),
  itemsTotal: amount, grandTotal: amount, charges, items: z.array(line).max(10000),
}).passthrough();
const reviewDraft = z.strictObject({
  preview: z.object({ fileHash: text, fileName: text, preview: z.array(container).min(1).max(1000) }).passthrough(),
  selectedSupplier: z.string().max(32), containerNumber: text, importDate: z.iso.date(),
  freightPaidBy: z.enum(["supplier", "parent"]), freightParentAccountId: z.string().max(32),
  importCurrency: z.enum(["", "USD", "ZMW"]),
});
export function parsePOReviewDraft(value: unknown): POImportDraft {
  return reviewDraft.parse(value);
}
