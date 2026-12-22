import { z } from "zod";
import {
    id,
    decimal,
    amount,
    day,
    account,
    notes,
    blankOnly,
    moneyFields,
    validExchange,
} from "./browserTransactionFields";
export const payment = z
  .strictObject({
    voucherType: z.enum(["Payment", "Receipt"]),
    voucherDate: day,
    effectiveDate: day.nullish(),
    paymentAccountType: account,
    paymentAccountId: id,
    paymentAccountName: z.string().optional(),
    // These narrations are not preserved by the server payment envelope.
    paymentAccountNarration: blankOnly,
    entries: z
      .array(
        z.strictObject({
          accountType: account,
          accountId: id,
          accountName: z.string().optional(),
          amount,
          narration: blankOnly,
        })
      )
      .min(1)
      .max(200),
    notes,
    optional: z.boolean().optional(),
    ...moneyFields,
  })
  .refine(validExchange);

// Standard USD journals only. Exact integer cents avoid rounding a
// supposedly balanced journal into an unbalanced ledger posting.
export const journal = z
  .strictObject({
    voucherDate: day,
    effectiveDate: day.nullish(),
    notes,
    optional: z.literal(false).optional(),
    currency: z.literal("USD").optional(),
    exchangeRate: z.union([z.literal(1), z.literal("1")]).nullish(),
    entries: z
      .array(
        z.strictObject({
          type: z.enum(["DR", "CR"]),
          accountType: z.literal("ledger"),
          accountId: id,
          accountName: z.string().optional(),
          amount: decimal(15, 2, true),
          narration: z.string().max(1000).nullish(),
        })
      )
      .min(2)
      .max(200),
  })
  .refine((value) => {
    try {
      let debit = 0n,
        credit = 0n;
      for (const line of value.entries) {
        const [whole, fraction = ""] = String(line.amount).split(".");
        if (!/^\d+$/.test(whole) || !/^\d{0,2}$/.test(fraction)) return false;
        const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
        if (cents <= 0n) return false;
        if (line.type === "DR") debit += cents;
        else credit += cents;
      }
      return debit > 0n && debit === credit;
    } catch {
      return false;
    }
  });
