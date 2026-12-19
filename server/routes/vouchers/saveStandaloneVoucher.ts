// Extracted from ./voucherCreateRoutes.ts
import { assertApprovedZmwVoucherRate } from "../../services/accounting/zambia/zambiaVoucherRatePolicy";
import { infrastructurePostingIdentity } from "../../services/accounting/infrastructureVoucherIdentity";
import type { Request } from "express";
import { storage } from "../../storage";
import { getCurrentExchangeRate } from "../helpers/_helpers";
import { type InsertVoucher } from "@shared/schema";
import Decimal from "decimal.js";
import { defined } from "@shared/defined";

export async function saveStandaloneVoucher(
  req: Request,
  companyId: number,
  totalAmount: string,
  voucherType: unknown
) {
  const textField = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined);
  const exchangeRate = await getCurrentExchangeRate(companyId);
  const headerCurrency =
    typeof req.body.currency === "string" && /^[A-Z]{3}$/.test(req.body.currency) ? req.body.currency : "USD";
  const approvedHeaderRate = await assertApprovedZmwVoucherRate(
    companyId,
    String(req.body.voucherDate),
    headerCurrency,
    req.body.exchangeRate
  );
  const historicalBaseTotal = historicalVoucherBaseTotal(totalAmount, headerCurrency, approvedHeaderRate);
  const voucher = await storage.createVoucher({
    companyId,
    voucherNumber: String(req.body.voucherNumber),
    // insertVoucherSchema's enum omits types this route legitimately
    // receives (StockTransfer/Transfer from POS, Production, Mixed).
    voucherType: String(voucherType) as InsertVoucher["voucherType"],
    voucherDate: String(req.body.voucherDate),
    totalAmount: historicalBaseTotal,
    description: textField(req.body.description),
    optional: req.body.optional ?? false,
    currency: headerCurrency,
    locationId: Number.isInteger(req.body.locationId) ? req.body.locationId : undefined,
    locationName: textField(req.body.locationName),
    effectiveDate: textField(req.body.effectiveDate) ?? null,
    exchangeRate: storedHeaderRate(headerCurrency, approvedHeaderRate, exchangeRate),
    sourceModule: "ERP",
    postingSource: infrastructurePostingIdentity("manual-voucher", `${companyId}:${req.body.voucherNumber}`, "create"),
  });
  return voucher;
}
// A standalone voucher's total_amount is always historical USD, including when
// its user-facing header is entered in Kwacha.
function historicalVoucherBaseTotal(totalAmount: string, headerCurrency: string, approvedHeaderRate: string | null) {
  return headerCurrency === "ZMW"
    ? new Decimal(totalAmount)
        .div(new Decimal(defined(approvedHeaderRate, "approved ZMW voucher rate")))
        .toDecimalPlaces(6)
        .toFixed(6)
    : totalAmount;
}

// The header rate stored on the voucher: the approved Kwacha rate, else the company's current rate.
function storedHeaderRate(headerCurrency: string, approvedHeaderRate: string | null, exchangeRate: unknown) {
  if (headerCurrency === "ZMW") return approvedHeaderRate ?? undefined;
  return exchangeRate == null ? undefined : String(exchangeRate);
}
