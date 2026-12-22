import { z } from "zod";
import { emptyQuery, stringParam, type RequestSchemas } from "../../lib/validateRequest";
import { optionalNumeric, optionalText } from "../vouchers/voucherWriteInputSchemas";
import { voucherEntries, vouchers } from "@shared/schema";
export const editVoucherEntryInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    debitAmount: optionalNumeric,
    creditAmount: optionalNumeric,
    transactionDebitAmount: optionalNumeric,
    transactionCreditAmount: optionalNumeric,
    historicalExchangeRate: optionalNumeric,
    transactionCurrency: optionalText,
    narration: optionalText,
  }),
} satisfies RequestSchemas;

import type { Response } from "express";
type Edit = z.infer<typeof editVoucherEntryInput.body>;
type Row = { entry: typeof voucherEntries.$inferSelect; voucher: typeof vouchers.$inferSelect };
function rateRefusal(row: Row, body: Edit, res: Response) {
  const originalRate = String(row.entry.historicalExchangeRate ?? row.voucher.exchangeRate ?? "");
  const requestedRate = body.historicalExchangeRate;
  if (
    !originalRate ||
    !Number.isFinite(Number(originalRate)) ||
    Number(originalRate) <= 0 ||
    (requestedRate != null && Number(requestedRate) !== Number(originalRate))
  ) {
    return res.status(409).json({
      code: "ZMW_ENTRY_RATE_LOCKED",
      message: "The original Kwacha exchange rate is missing or cannot be changed.",
    });
  }
}
function kwachaRefusal(row: Row, body: Edit, res: Response) {
  if (
    (body.transactionCurrency != null && String(body.transactionCurrency).toUpperCase() !== "ZMW") ||
    (row.entry.transactionCurrency && row.entry.transactionCurrency !== "ZMW")
  ) {
    return res.status(409).json({
      code: "ZMW_ENTRY_CURRENCY_LOCKED",
      message: "Posted Kwacha entry currency is immutable. Reverse and rebook to change it.",
    });
  }

  const refused = rateRefusal(row, body, res);
  if (refused) return refused;
  if (row.entry.transactionDebitAmount == null || row.entry.transactionCreditAmount == null) {
    return res.status(409).json({
      code: "ZMW_ENTRY_NATIVE_AMOUNT_UNRESOLVED",
      message: "Historical Kwacha original amounts must be resolved before editing.",
    });
  }
}

function nativeAmounts(row: Row, body: Edit) {
  // For migrated entries, legacy debitAmount/creditAmount inputs are treated as
  // transaction-currency values. New clients may submit explicit transaction fields.
  const txDebit =
    body.transactionDebitAmount ?? body.debitAmount ?? row.entry.transactionDebitAmount ?? row.entry.debitAmount ?? "0";
  const txCredit =
    body.transactionCreditAmount ??
    body.creditAmount ??
    row.entry.transactionCreditAmount ??
    row.entry.creditAmount ??
    "0";
  return { txDebit, txCredit };
}
function legacyRefusal(row: Row, body: Edit, res: Response) {
  const isLegacyForeign =
    !row.entry.transactionCurrency && String(row.voucher.currency || "USD").toUpperCase() !== "USD";

  if (isLegacyForeign && body.transactionDebitAmount === undefined && body.transactionCreditAmount === undefined) {
    return res.status(409).json({
      code: "HISTORICAL_CURRENCY_DATA_UNRESOLVED",
      message:
        "This legacy foreign-currency entry has no preserved transaction amount. " +
        "Run the backfill dry-run and review it before editing the amount.",
    });
  }
}
export function editAmounts(row: Row, body: Edit, res: Response) {
  if (row.voucher.currency === "ZMW") {
    const refused = kwachaRefusal(row, body, res);
    if (refused) return { refused };
  }
  const refused = legacyRefusal(row, body, res);
  if (refused) return { refused };
  const transactionCurrency =
    body.transactionCurrency || row.entry.transactionCurrency || row.voucher.currency || "USD";
  const historicalRate =
    body.historicalExchangeRate ?? row.entry.historicalExchangeRate ?? row.voucher.exchangeRate ?? null;
  return { transactionCurrency, historicalRate, ...nativeAmounts(row, body) };
}
