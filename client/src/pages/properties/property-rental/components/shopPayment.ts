// The ERP resolves foreign payments from its recorded company rates.
export function shopPaymentState(prefix: string, currency: string) {
  const outgoing = prefix === "erp-rental-shops";
  return { outgoing, usesRecordedRate: outgoing && currency !== "USD" };
}
