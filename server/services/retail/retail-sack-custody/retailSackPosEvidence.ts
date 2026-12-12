import { z } from "zod";

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const qty = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const money = z.string().regex(/^\d{1,14}\.\d{6}$/);
const cents = z.string().regex(/^\d{1,14}\.\d{2}$/);
const rangeSchema = z.strictObject({
  sackId: id,
  sackReference: z.string().min(1),
  rowNumber: id,
  variantId: id,
  locationId: id,
  offset: qty,
  quantity: id,
  value: money,
});
export const savedSackSaleAllocationSchema = z.strictObject({
  format: z.literal(1),
  quantity: id,
  ranges: z.array(rangeSchema),
  legacyQuantity: qty,
  legacyCost: money,
  exactCost: money,
  bookedCost: cents,
  legacyBookedCost: cents,
});
export type SackSaleAllocation = z.infer<typeof savedSackSaleAllocationSchema>;
