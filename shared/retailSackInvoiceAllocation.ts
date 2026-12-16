/** Allocate an invoice's full cost in integer cents, preserving the grand total.
 * Divide charges and discounts equally by physical sack. Cumulative rounding avoids lost cents.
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
  let previous = 0;
  return goods.map((cost, index) => {
    const through = Math.sign(charges) * Math.round((Math.abs(charges) * (index + 1)) / goods.length);
    const landed = cost + through - previous;
    previous = through;
    if (landed < 0) throw new Error("Equal discount exceeds a sack's cost");
    return landed;
  });
}
