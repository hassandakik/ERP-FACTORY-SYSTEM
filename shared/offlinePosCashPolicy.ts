/** The production scope qualified by the browser POS pilot. */
export const OFFLINE_POS_SALE_KIND = "pos.sale.v1";
export const OFFLINE_POS_SALE_ROUTE = "/api/pos/sales";

export function isOfflinePosCashInput(input: unknown, businessDate?: string): boolean {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const sale = input as Record<string, unknown>;
  return (
    sale.paymentAccountType === "cash" &&
    typeof sale.clientSaleId === "string" &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(sale.clientSaleId) &&
    sale.currency === "USD" &&
    (businessDate === undefined || sale.voucherDate === businessDate) &&
    sale.isCreditSale !== true &&
    sale.shiftId == null &&
    Number.isSafeInteger(sale.locationId) &&
    Number(sale.locationId) > 0 &&
    Number.isSafeInteger(sale.paymentAccountId) &&
    Number(sale.paymentAccountId) > 0
  );
}
