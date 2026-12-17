import type { Evidence, Line, Money } from "./historicalPurchaseEvidenceTypes";

export function cents(value: Money): bigint {
  const text = value ?? "0";
  if (!/^\d+(?:\.\d{1,2}0*)?$/.test(text)) throw new Error("Original amount must be nonnegative and cent-exact");
  const [whole, fraction = ""] = text.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.slice(0, 2).padEnd(2, "0"));
}
export function money(value: bigint): string {
  return (value / 100n).toString() + "." + (value % 100n).toString().padStart(2, "0");
}
export function signed(line: Line): bigint {
  const debit = cents(line.debitAmount),
    credit = cents(line.creditAmount);
  if (
    (debit === 0n) === (credit === 0n) ||
    (line.transactionCurrency !== null && line.transactionCurrency !== "USD") ||
    (line.baseDebitAmount !== null && cents(line.baseDebitAmount) !== debit) ||
    (line.baseCreditAmount !== null && cents(line.baseCreditAmount) !== credit) ||
    [
      line.ledgerAccountId,
      line.supplierId,
      line.bankAccountId,
      line.fixedAssetId,
      line.employeeId,
      line.customerId,
      line.factorySupplierId,
    ].filter((id) => id !== null).length !== 1
  )
    throw new Error("Original periodic voucher has unsupported lines");
  return debit - credit;
}
export function originalVoucher(
  d: Evidence,
  id: number | null,
  companyId: number,
  kind: string,
  gross: bigint,
  asOf: string
) {
  const candidates = d.voucherRows.filter((v) => v.id === id);
  const v = candidates[0];
  if (
    candidates.length !== 1 ||
    !v ||
    v.companyId !== companyId ||
    v.voucherType !== kind ||
    v.currency !== "USD" ||
    v.optional ||
    v.deletedAt ||
    v.reversalOfVoucherId ||
    (v.effectiveDate ?? v.voucherDate) > asOf ||
    cents(v.totalAmount) !== gross ||
    d.voucherRows.some((r) => r.reversalOfVoucherId === v.id && !r.deletedAt && !r.optional)
  )
    throw new Error("Original subsidiary or parent voucher is missing, reversed or mismatched");
  return v;
}
export function matchesLegacyNumber(
  voucherNumber: string,
  companyId: number,
  poNumber: string,
  unqualifiedUnique: boolean,
  reviewedCorrection = false
) {
  const prefixes = ["IC-" + companyId + "-" + poNumber + "-", ...(unqualifiedUnique ? ["IC-" + poNumber + "-"] : [])];
  return prefixes.some(
    (prefix) =>
      voucherNumber.startsWith(prefix) &&
      (/^[0-9]+$/.test(voucherNumber.slice(prefix.length)) ||
        (reviewedCorrection && /^SQLFIX-[0-9]{8}$/.test(voucherNumber.slice(prefix.length))))
  );
}
