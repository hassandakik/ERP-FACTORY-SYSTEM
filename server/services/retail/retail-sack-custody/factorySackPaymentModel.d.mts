export function sackPaymentCents(raw: string): bigint;
export function sackPaymentMoney(value: bigint): string;
export function allocateSackPayment(
  amount: string,
  allocations: readonly { receiptId: number; amount: string }[],
  balances: Record<string, string>,
): Record<string, string>;
