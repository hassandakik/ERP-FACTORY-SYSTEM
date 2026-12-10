import { assertApprovedZmwVoucherRate, ZambiaVoucherRateError } from "../accounting/zambia/zambiaVoucherRatePolicy";
import { toMoney, MoneyDecimal } from "../../lib/money";
import type { ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";

/** The selected company's date-specific approved rate, never a display-only rate. */
export async function payrollPaymentRate(companyId: number, date: string, currency?: string, suppliedRate?: string | number | null) {
  if (currency !== "ZMW") return null;
  const rate = await assertApprovedZmwVoucherRate(companyId, date, currency, suppliedRate);
  if (!rate) throw new ZambiaVoucherRateError("Approved USD/ZMW payroll rate is required.");
  return rate;
}
export function payrollPaymentMeta(rate: string | null) {
  return rate ? { currency: "ZMW", exchangeRate: rate } : {};
}

/** Native input for withdrawals; USD salary basis for payroll runs and worker selections.
 * The payment credit is the sum of the original native debits, not a separately rounded conversion.
 */
export function payrollPaymentLines(lines: ErpVoucherLine[], rate: string | null, input: "native" | "usd"): ErpVoucherLine[] {
  if (!rate) return lines;
  let nativeTotal = new MoneyDecimal(0);
  const debitLines = lines.filter(line => toMoney(line.debit ?? 0).gt(0)).map(line => {
    const entered = toMoney(line.debit ?? 0);
    const native = (input === "usd" ? entered.times(rate) : entered).toDecimalPlaces(2);
    const base = native.div(rate);
    if (native.lte(0) || base.toDecimalPlaces(2).lte(0))
      throw new ZambiaVoucherRateError("Payroll payment is below the minimum USD posting amount.");
    if (input === "usd" && !base.toDecimalPlaces(2).eq(entered.toDecimalPlaces(2)))
      throw new ZambiaVoucherRateError("The native payment cannot settle the selected USD salary at cent precision.");
    nativeTotal = nativeTotal.plus(native);
    return { ...line, debit: base, transaction: { currency: "ZMW", amount: native, rate } };
  });
  const credits = lines.filter(line => toMoney(line.credit ?? 0).gt(0));
  if (credits.length !== 1 || !debitLines.length)
    throw new ZambiaVoucherRateError("A payroll payment requires positive debits and one funding credit.");
  return [...debitLines, { ...credits[0], credit: nativeTotal.div(rate), transaction: { currency: "ZMW", amount: nativeTotal, rate } }];
}
