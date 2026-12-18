import type { Voucher, Entry } from "./phase2ReviewTypes";

export const norm = (v: string | null) =>
  String(v ?? "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
export const cents = (v: string | null) => {
  const value = v ?? "0";
  if (!/^-?\d+(?:\.\d{1,2}0*)?$/.test(value)) throw new Error("Non-cent accounting evidence");
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  const n = BigInt(whole) * 100n + BigInt(fraction.slice(0, 2).padEnd(2, "0"));
  return negative ? -n : n;
};
export function amount(v: bigint) {
  const n = v < 0n ? -v : v;
  return (v < 0n ? "-" : "") + n / 100n + "." + (n % 100n).toString().padStart(2, "0");
}
export const live = (v: Voucher, asOf: string, reversed: ReadonlySet<number>) =>
  !v.optional &&
  !v.deletedAt &&
  !v.reversalOfVoucherId &&
  !reversed.has(v.id) &&
  (v.effectiveDate ?? v.voucherDate) <= asOf;
export const booked = (v: Voucher) => v.effectiveDate ?? v.voucherDate;
export function signed(e: Entry) {
  const dr = cents(e.debitAmount),
    cr = cents(e.creditAmount);
  if (
    dr < 0n ||
    cr < 0n ||
    (dr === 0n) === (cr === 0n) ||
    (e.transactionCurrency !== null && e.transactionCurrency !== "USD") ||
    (e.baseDebitAmount !== null && cents(e.baseDebitAmount) !== dr) ||
    (e.baseCreditAmount !== null && cents(e.baseCreditAmount) !== cr) ||
    [
      e.ledgerAccountId,
      e.supplierId,
      e.bankAccountId,
      e.fixedAssetId,
      e.employeeId,
      e.customerId,
      e.factorySupplierId,
    ].filter((x) => x !== null).length !== 1
  )
    throw new Error("Unsupported parent journal leg");
  return dr - cr;
}
export function exactContainerToken(text: string | null | undefined, number: string) {
  const n = number.trim().toUpperCase();
  if (!n || n.length > 100) return false;
  const hay = String(text ?? "").toUpperCase();
  let i = hay.indexOf(n);
  while (i >= 0) {
    const left = i === 0 || !/[A-Z0-9]/.test(hay[i - 1]);
    const right = i + n.length === hay.length || !/[A-Z0-9]/.test(hay[i + n.length]);
    if (left && right) return true;
    i = hay.indexOf(n, i + 1);
  }
  return false;
}
export function legacyParentNumberMatches(number: string, childId: number, poNumber: string) {
  return [
    "IC-" + childId + "-" + poNumber + "-",
    "IC-" + poNumber + "-",
    "INTERCO-PARENT-" + poNumber + "-",
    "INTERCO-" + poNumber + "-",
  ].some((prefix) => number.startsWith(prefix) && /^(?:[0-9]+|SQLFIX-[0-9]{8})$/.test(number.slice(prefix.length)));
}
