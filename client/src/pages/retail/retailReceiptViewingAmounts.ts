import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { formatProjectedUsd, type UsdReportProjection } from "@/lib/usdReportProjection";

export interface ReceiptAmounts {
  currency: string;
  purchaseTotal: string;
  baseTotal: string;
}

export function receiptOriginalAmount(receipt: ReceiptAmounts): string {
  return formatMoneyDisplay(receipt.purchaseTotal, { currency: receipt.currency });
}

/** Keep the original exact amount. A separate viewing equivalent is needed
 * only for a currency that is neither the original denomination nor USD. */
export function receiptDisplayEquivalent(receipt: ReceiptAmounts, projection: UsdReportProjection): string | null {
  const originalCurrency = normalizeAccountingCurrencyAlias(receipt.currency);
  if (projection.currencyCode === "USD" || projection.currencyCode === originalCurrency) return null;
  return formatProjectedUsd(projection, receipt.baseTotal);
}

export function receiptPayableView(receipt: ReceiptAmounts, projection: UsdReportProjection) {
  const original = receiptOriginalAmount(receipt);
  if (projection.currencyCode === normalizeAccountingCurrencyAlias(receipt.currency)) {
    return { viewing: original, original: null };
  }
  return { viewing: formatProjectedUsd(projection, receipt.baseTotal), original };
}
