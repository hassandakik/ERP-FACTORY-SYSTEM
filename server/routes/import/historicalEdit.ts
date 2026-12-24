// Extracted from ./intercompany-linked-edits.ts
import { z } from "zod";
import { positive, cents, date, edit } from "./intercompany-linked-edits-helpers";

const freightPayerChange = z.strictObject({
  creditor: z.union([
    z.strictObject({ payer: z.literal("supplier"), accountId: z.null() }),
    z.strictObject({ payer: z.literal("parent"), accountId: positive }),
  ]),
  confirmedUnpaidFreight: z.literal(true),
});
export const historicalEdit = edit
  .extend({
    freightPayerChange: freightPayerChange.optional(),
    additionalCarrierFreight: z.literal(true).optional(),
    postingDate: date.optional(),
    charges: z
      .strictObject({
        freight: cents,
        surcharge: cents,
        fumigation: cents,
        documentCharges: cents,
        discount: cents,
        otherCharges: cents,
      })
      .optional(),
    lines: z
      .array(
        z.strictObject({
          lineLinkId: positive,
          quantity: z.string().min(1).max(40),
          rate: z.string().min(1).max(40),
          itemName: z
            .string()
            .min(1)
            .max(300)
            .refine((v) => v.trim().length > 0),
          replacementStockItemId: positive.optional(),
        })
      )
      .min(1)
      .max(3000),
    supplierAdjustmentReference: z.string().trim().min(5).max(180),
    documentEvidence: z.string().trim().min(8).max(2000),
    confirmedNewSupplierAdjustment: z.literal(true),
  })
  .strict();
