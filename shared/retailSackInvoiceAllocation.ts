/** Allocate an invoice's full cost in integer cents, preserving the grand total.
 * Extra charges/discounts follow goods value; if every goods value is zero,
 * allocate equally by physical sack. Cumulative rounding avoids lost cents.
 */
export const MAX_INVOICE_SACKS = 250;
export const MAX_SACK_INVOICE_CENTS = 1_000_000_000_000;
export function allocateSackInvoiceCents(goods: readonly number[], charges: number): number[] {
  const valid = (value: number) => Number.isSafeInteger(value) && Math.abs(value) <= MAX_SACK_INVOICE_CENTS;
  if (!goods.length || goods.length > MAX_INVOICE_SACKS || !valid(charges) || goods.some((v) => !valid(v) || v < 0))
    throw new Error("Invalid sack invoice costs or quantity (maximum 250 sacks)");
  const subtotal = goods.reduce((sum, value) => sum + value, 0);
  const total = subtotal + charges;
  if (!valid(subtotal) || !valid(total) || total < 0) throw new Error("Invalid sack invoice grand total");
  const weights = subtotal ? goods : goods.map(() => 1);
  const denominator = BigInt(subtotal || goods.length);
  const amount = BigInt(total);
  let cumulative = 0n;
  let allocated = 0n;
  return weights.map((weight) => {
    cumulative += BigInt(weight);
    const next = (2n * amount * cumulative + denominator) / (2n * denominator);
    const piece = next - allocated;
    allocated = next;
    return Number(piece);
  });
}
