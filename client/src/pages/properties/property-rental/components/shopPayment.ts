// The shared form also serves incoming warehouse and Properties receipts.
export function shopPaymentState(prefix: string, currency: string, rate: string) {
  const outgoing = prefix === "erp-rental-shops";
  const value = Number(rate);
  const invalidRate = outgoing && currency !== "USD" &&
    (!Number.isFinite(value) || value <= 0 || (currency === "CFA" && value <= 1));
  return { outgoing, invalidRate };
}
