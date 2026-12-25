// Extracted from ./retailSupplierPurchaseService.ts
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { z } from "zod";
import {
  normalizeVoucherEntryAmounts,
  normalizeCurrencyCode,
  validateHistoricalRate,
} from "../../accounting/currencyAmounts";

const price = z.coerce.number().finite().nonnegative().max(1_000_000_000);

export const retailSupplierPurchaseSchema = z
  .object({
    idempotencyKey: z.string().trim().min(12).max(191),
    supplierId: z.coerce.number().int().positive(),
    locationId: z.coerce.number().int().positive(),
    invoiceReference: z.string().trim().min(1).max(100),
    // Omitted by legacy clients; an empty string requests an automatic sack code.
    sackReference: z
      .string()
      .trim()
      .max(100)
      .refine((value) => !/^SACK-ID-/i.test(value), "SACK-ID- is reserved for automatic sack codes")
      .optional(),
    // A supplier invoice can be received in multiple batches only when every
    // batch declares partial receipt and has its own delivery reference.
    partialReceipt: z.boolean().default(false),
    deliveryReference: z.string().trim().max(100).optional().default(""),
    /** Company-owned PDF/JPG/PNG uploaded to the existing file store. */
    invoiceFileId: z.number().int().positive().nullable().optional(),
    invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    currency: z.string().trim().min(3).max(3).default("USD"),
    exchangeRate: z.union([z.string(), z.number()]).nullable().optional(),
    lines: z
      .array(
        z.object({
          rowNumber: z.number().int().min(2),
          name: z.string().trim().min(1).max(240),
          brand: z.string().trim().max(120).default("Other / No Brand"),
          category: z.string().trim().min(1).max(160),
          color: z.string().trim().min(1).max(100).default("Default"),
          size: z.string().trim().min(1).max(100).default("One Size"),
          quantity: z.number().int().min(1).max(100000),
          costPrice: price,
          sellingPrice: price,
          description: z.string().trim().max(5000).optional(),
          sku: z.string().trim().max(191).default(""),
          barcode: z.string().trim().max(191).default(""),
          imageUrls: z
            .array(z.string().regex(/^\/api\/retail\/media\/\d+$/))
            .max(4)
            .default([]),
        })
      )
      .min(1)
      .max(5000),
  })
  .superRefine((input, context) => {
    if (input.partialReceipt && !input.deliveryReference.trim()) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["deliveryReference"],
        message: "Each partial receipt requires a unique delivery reference",
      });
    }
    if (!input.partialReceipt && input.deliveryReference.trim()) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["deliveryReference"],
        message: "Delivery reference is only used for partial supplier receipts",
      });
    }
  });

export type RetailSupplierPurchaseInput = z.infer<typeof retailSupplierPurchaseSchema>;

export function retailSupplierPurchaseFingerprint(input: RetailSupplierPurchaseInput): string {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

export function parseRetailSupplierPurchase(raw: unknown) {
  const input = retailSupplierPurchaseSchema.parse(raw);
  const currency = normalizeCurrencyCode(input.currency);
  // vouchers.exchange_rate is NUMERIC(20,6); normalize entries and stock
  // valuation against the exact rate that the voucher itself can persist.
  // Otherwise a 10dp entry rate can disagree with the stored 6dp voucher rate.
  const sourceRate =
    currency === "USD"
      ? new Decimal(1)
      : validateHistoricalRate(input.exchangeRate, "Supplier invoice currency units per USD");
  const rate = sourceRate.toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
  if (!rate.isFinite() || rate.lte(0) || rate.gte("100000000000000")) {
    throw new Error("Supplier exchange rate is outside the supported accounting voucher precision");
  }
  const rateString = rate.toFixed(6);
  const fingerprint = retailSupplierPurchaseFingerprint(input);
  const transactionTotal = input.lines
    .reduce((sum, line) => sum.plus(new Decimal(line.quantity).times(line.costPrice)), new Decimal(0))
    .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
  if (
    transactionTotal.lt(0) ||
    transactionTotal.gte("100000000000000") ||
    (transactionTotal.isZero() && input.lines.some((line) => line.costPrice > 0))
  ) {
    throw new Error("Supplier purchase amount must be non-negative and fit the accounting ledger precision");
  }
  const debit = transactionTotal.isZero()
    ? null
    : normalizeVoucherEntryAmounts({
        transactionCurrency: currency,
        baseCurrency: "USD",
        transactionDebitAmount: transactionTotal.toFixed(6),
        transactionCreditAmount: "0",
        historicalRate: rateString,
      });
  const credit = transactionTotal.isZero()
    ? null
    : normalizeVoucherEntryAmounts({
        transactionCurrency: currency,
        baseCurrency: "USD",
        transactionDebitAmount: "0",
        transactionCreditAmount: transactionTotal.toFixed(6),
        historicalRate: rateString,
      });
  return { input, currency, rate, rateString, fingerprint, transactionTotal, debit, credit };
}
