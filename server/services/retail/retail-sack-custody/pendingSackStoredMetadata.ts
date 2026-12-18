// Extracted from ./retailPendingSackService.ts
import { z } from "zod";
import { retailSupplierPurchaseSchema } from "../retail-supplier-purchase/parseRetailSupplierPurchase";

const identity = z.string().trim().min(1).max(100);
const positiveId = z.number().int().positive();
export const money = z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/);

export const pendingSackReceiptSchema = z.strictObject({
  idempotencyKey: z.string().trim().min(12).max(191),
  supplierId: positiveId,
  locationId: positiveId,
  baleType: z.string().trim().min(1).max(240).optional(),
  articleCode: z.string().trim().min(1).max(191).optional(),
  sackReference: identity.refine((value) => !/^SACK-ID-/i.test(value), "Reserved sack reference"),
  invoiceReference: identity,
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  currency: z.string().trim().length(3).default("USD"),
  exchangeRate: z.union([z.string(), z.number()]).optional(),
  totalCost: money,
});

export const pendingSackLineSchema = retailSupplierPurchaseSchema.shape.lines.element
  .omit({ costPrice: true })
  .strict();
export const pendingSackContentsSchema = z.strictObject({
  expectedVersion: z.number().int().nonnegative(),
  // The caller may append validated spreadsheet rows, then save a complete
  // snapshot using the current version. Cost is deliberately not client input.
  lines: z.array(pendingSackLineSchema).max(50000),
});
export type DraftLine = z.infer<typeof pendingSackLineSchema>;
export const pendingSackStoredMetadata = z
  .object({
    status: z.literal("pending"),
    version: z.number().int().nonnegative(),
    supplierId: positiveId,
    locationId: positiveId,
    baseTotal: money,
    sackReference: z.string().trim().min(1).max(191),
    invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    voucherId: positiveId.nullable(),
    pendingAccountId: positiveId.nullable(),
    contents: z.array(pendingSackLineSchema).max(50000),
  })
  .passthrough();
