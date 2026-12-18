import { z } from "zod";

export const scanSchema = z
  .strictObject({
    barcode: z.string().trim().min(1).max(191).optional(),
    variantId: z.coerce.number().int().positive().optional(),
    quantity: z.coerce.number().finite().positive().optional(),
    mode: z.enum(["increment", "set"]).optional(),
    note: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((value) => Boolean(value.barcode) || Boolean(value.variantId), {
    message: "A barcode or variant is required",
  });
