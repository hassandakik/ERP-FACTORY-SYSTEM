/** Exact nonnegative linked-PO quantities (3 decimals) and USD rates (2 decimals).
 * Keep the browser preview consistent with server-side half-up line rounding. */
function scaled(value: string, digits: number): bigint | null {
  const match = /^(\d{1,18})(?:\.(\d+))?$/.exec(value);
  if (!match || (match[2]?.length ?? 0) > digits) return null;
  return BigInt(match[1] + (match[2] ?? "").padEnd(digits, "0"));
}

function formatCents(value: bigint): string {
  const abs = value < 0n ? -value : value;
  return (value < 0n ? "-" : "") + (abs / 100n).toString() + "." + (abs % 100n).toString().padStart(2, "0");
}

export function linkedLineAmount(quantity: string, rate: string): string | null {
  const q = scaled(quantity, 3), r = scaled(rate, 2);
  if (q === null || r === null || q <= 0n || q >= 10000000000000n || r >= 1000000000000n) return null;
  return formatCents((q * r + 500n) / 1000n);
}

/** Sum already rounded USD cents, including discounts represented as negative amounts. */
export function sumLinkedAmounts(values: readonly string[]): string | null {
  let cents = 0n;
  for (const value of values) {
    const negative = value.startsWith("-");
    const n = scaled(negative ? value.slice(1) : value, 2);
    if (n === null) return null;
    cents += negative ? -n : n;
  }
  return formatCents(cents);
}
