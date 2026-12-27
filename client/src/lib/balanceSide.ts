/**
 * Returns tailwind text-color classes for a Dr/Cr balance side.
 * Dr (Debit)  = green
 * Cr (Credit) = red
 */
export function drCrClass(side: string | null | undefined): string {
  if (!side) return "";
  return side.toUpperCase() === "CR" ? "text-destructive-soft-foreground" : "text-success-soft-foreground";
}

/**
 * Balance amounts in the monthly GL report use a credit-positive signed value.
 * A negative number is Dr (green), a positive number is Cr (red); zero is neutral.
 * Use drCrClass directly for reports using debit-positive signs.
 */
export function creditPositiveBalanceClass(balance: number): string {
  if (!Number.isFinite(balance) || balance === 0) return "text-muted-foreground";
  return drCrClass(balance > 0 ? "Cr" : "Dr");
}
