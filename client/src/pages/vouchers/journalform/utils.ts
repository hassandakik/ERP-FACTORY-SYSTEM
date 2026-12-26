/**
 * Pure helpers and lookup tables for the JournalForm page.
 *
 * Extracted from JournalForm.tsx during the Phase 4 god-file split.
 */
import { z } from "zod";
import { vouchersText } from "@/i18n/catalog/vouchers";

export const journalEntrySchema = z.object({
  type: z.enum(["DR", "CR"]),
  accountType: z.enum(["ledger", "bank", "supplier", "employee", "fixedAsset", "customer", "factorySupplier"]),
  accountId: z.number().min(1, { error: () => vouchersText("vouchers.pleaseSelectAnAccount") }),
  accountName: z.string(),
  amount: z
    .string()
    .min(1, { error: () => vouchersText("vouchers.amountRequired") })
    .refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) > 0, { message: "Amount must be a positive number" }),
  narration: z.string().optional(),
});

export const journalFormSchema = z.object({
  voucherDate: z.date(),
  entries: z.array(journalEntrySchema).min(1, { error: () => vouchersText("vouchers.addAtLeastOneEntry") }),
  notes: z.string().optional(),
  optional: z.boolean().default(false),
});
