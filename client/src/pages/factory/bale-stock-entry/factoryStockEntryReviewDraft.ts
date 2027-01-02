import { z } from "zod";

const id = z.number().int().positive().max(999_999_999);
const selection = z.string().regex(/^[1-9]\d{0,8}$/);
const draftSchema = z
  .strictObject({
    cart: z
      .array(
        z.strictObject({
          productId: id,
          productName: z.string().min(1).max(500),
          qty: z.number().int().positive().max(100_000),
          weightPerBaleKg: z.number().finite().positive().max(100_000),
          finalizedBy: id.nullable(),
          pending: z.boolean().optional(),
          overrideLogoId: id.nullable(),
          productionPositionId: id.nullable(),
        })
      )
      .min(1)
      .max(2),
    selectedLocationId: z.union([z.literal(""), selection]),
    entryDate: z.iso.date(),
    selectedCustomerId: z.union([z.literal("none"), selection]),
    selectedLogoId: id.nullable(),
  })
  .refine((value) => new Set(value.cart.map((item) => item.productId)).size === value.cart.length, "Duplicate product");
export type FactoryStockEntryReviewDraft = z.infer<typeof draftSchema>;
export function parseFactoryStockEntryReviewDraft(value: unknown): FactoryStockEntryReviewDraft {
  return draftSchema.parse(value);
}
