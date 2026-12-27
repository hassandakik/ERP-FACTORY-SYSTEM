import { HttpError } from "../../lib/httpError";
import type { VerifiedFactoryImportManifest } from "../../services/import/verifiedFactoryImportManifest";

/** Exact signed charge rows and cent validation independent of JS floats. */
export function planAtomicFactoryInvoice(manifest: VerifiedFactoryImportManifest) {
  const cents = (s: string, signed = false) => {
    if (typeof s !== "string" || !(signed ? /^-?\d+\.\d{2}$/ : /^\d+\.\d{2}$/).test(s))
      throw new HttpError(409, "Factory invoice money must be exact cents");
    return BigInt(s.replace(".", ""));
  };
  const text = (n: bigint) =>
    (n < 0n ? "-" : "") +
    ((n < 0n ? -n : n) / 100n).toString() +
    "." +
    ((n < 0n ? -n : n) % 100n).toString().padStart(2, "0");
  const goods = cents(manifest.goodsTotal);
  const charges = cents(manifest.chargesTotal, true);
  const invoice = cents(manifest.invoiceTotal);
  const ids = new Set<number>(),
    codes = new Set<string>();
  let lineSum = 0n;
  if (manifest.version !== 1 || !manifest.lines.length) throw new HttpError(409, "Factory invoice lines missing");
  for (const line of manifest.lines) {
    if (
      !Number.isSafeInteger(line.stockItemId) ||
      line.stockItemId <= 0 ||
      ids.has(line.stockItemId) ||
      typeof line.articleCode !== "string" ||
      !line.articleCode ||
      codes.has(line.articleCode) ||
      !Number.isSafeInteger(line.quantity) ||
      line.quantity <= 0
    )
      throw new HttpError(409, "Factory invoice line identity invalid");
    ids.add(line.stockItemId);
    codes.add(line.articleCode);
    const rate = cents(line.rate),
      amount = cents(line.lineTotal);
    if (rate <= 0n || amount !== rate * BigInt(line.quantity))
      throw new HttpError(409, "Factory invoice line amount mismatch");
    lineSum += amount;
  }
  const chargeRows = [
    { chargeType: "Freight", amount: cents(manifest.charges.freight) },
    { chargeType: "Surcharge", amount: cents(manifest.charges.surcharge) },
    { chargeType: "Fumigation", amount: cents(manifest.charges.fumigation) },
    { chargeType: "Document Charges", amount: cents(manifest.charges.documentCharges) },
    { chargeType: "Discount", amount: -cents(manifest.charges.discount) },
  ];
  if (
    lineSum !== goods ||
    chargeRows.reduce((sum, row) => sum + row.amount, 0n) !== charges ||
    invoice !== goods + charges ||
    invoice <= 0n
  )
    throw new HttpError(409, "Factory invoice totals do not reconcile");
  return {
    goodsTotal: text(goods),
    chargesTotal: text(charges),
    invoiceTotal: text(invoice),
    chargeRows: chargeRows
      .filter((row) => row.amount !== 0n)
      .map((row) => ({ chargeType: row.chargeType, amount: text(row.amount) })),
  };
}

export function validateVerifiedFactoryPostingDate(date: string, effectiveDate: string) {
  const valid = (value: string) =>
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value + "T00:00:00.000Z")) &&
    new Date(value + "T00:00:00.000Z").toISOString().slice(0, 10) === value;
  if (!valid(date) || !valid(effectiveDate) || date < effectiveDate)
    throw new HttpError(409, "Factory import date must be on or after the Properties enrollment date");
  return date;
}
