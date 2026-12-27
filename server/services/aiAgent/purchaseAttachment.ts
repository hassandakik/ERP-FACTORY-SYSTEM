/**
 * A purchase order read from a file the user attached, as answered by
 * POST /api/chatbot/parse-po-file. It is kept with the task so its lines reach
 * the import exactly as read, never retyped by the AI model.
 */
import { z } from "zod";

const MAX_LINES = 5000;
const text = z.string().max(500);
const amount = z.union([z.string().max(40), z.number()]);
const charge = amount.nullable().optional();

export const purchaseAttachmentSchema = z.strictObject({
  fileName: text,
  poNumber: text.nullish(),
  containerNumber: text.nullish(),
  importDate: text.nullish(),
  currency: text.nullish(),
  supplierId: z.number().int().positive().nullish(),
  supplierRaw: text.nullish(),
  lines: z
    .array(
      z.strictObject({
        rawName: text.nullish(),
        rawCode: text.nullish(),
        itemName: text.nullish(),
        stockItemId: z.number().int().positive().nullish(),
        qty: amount,
        rate: amount,
      })
    )
    .min(1)
    .max(MAX_LINES),
  charges: z
    .strictObject({
      freight: charge,
      surcharge: charge,
      fumigation: charge,
      documentCharges: charge,
      discount: charge,
      otherCharges: charge,
    })
    .nullish(),
});
