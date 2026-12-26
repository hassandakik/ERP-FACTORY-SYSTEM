/**
 * Pure helpers and lookup tables for the StockAdjustmentForm page.
 *
 * Extracted from StockAdjustmentForm.tsx during the Phase 4 god-file split.
 */
import { z } from "zod";
import { vouchersText } from "@/i18n/catalog/vouchers";

export const stockAdjustmentEntrySchema = z.object({
  type: z.enum(["CONSUME", "PRODUCE"]),
  stockItemId: z.number().min(1, { error: () => vouchersText("vouchers.pleaseSelectAStockItem") }),
  stockItemCode: z.string().default(""),
  stockItemName: z.string(),
  quantity: z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) !== 0, "Quantity cannot be zero"),
  rate: z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0, "Rate must be non-negative"),
});

export const stockAdjustmentFormSchema = z.object({
  voucherDate: z.date(),
  locationId: z.number().min(1, { error: () => vouchersText("vouchers.locationRequired") }),
  entries: z.array(stockAdjustmentEntrySchema).min(1, { error: () => vouchersText("vouchers.atLeastOneEntryIs") }),
  notes: z.string().optional(),
  optional: z.boolean().default(false),
});
