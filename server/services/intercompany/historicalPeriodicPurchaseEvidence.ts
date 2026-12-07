/** Exact, read-only proof of the original periodic purchase. Not a posting plan. */
type Money = string | null;
type Line = {
  companyId: number; voucherId: number; ledgerAccountId: number | null; supplierId: number | null;
  bankAccountId: number | null; fixedAssetId: number | null; employeeId: number | null;
  customerId: number | null; factorySupplierId: number | null;
  debitAmount: Money; creditAmount: Money; baseDebitAmount: Money; baseCreditAmount: Money;
  transactionCurrency: string | null;
};
type Account = {id: number; companyId: number; code: string; active: boolean; deletedAt: Date | null};
type Po = {id: number; companyId: number; supplierId: number; voucherId: number | null; currency: string;
  freightPaidBy: string | null; freight: Money; freightOwnAccountId: number | null; freightParentAccountId: number | null;
  nativeLineCount: number | null; historicalExchangeRate: Money};
type Evidence = {
  inventoryCutovers: readonly {companyId: number; cutover: unknown}[];
  pos: readonly {id: number; voucherId: number | null}[];
  supplierMasters: readonly {id: number; companyId: number}[];
  ledgerMasters: readonly Account[];
  voucherRows: readonly {id: number; companyId: number; voucherType: string; voucherNumber: string;
    optional: boolean; deletedAt: Date | null; reversalOfVoucherId: number | null; currency: string;
    voucherDate: string; effectiveDate: string | null; totalAmount: Money}[];
  entries: readonly Line[];
  postingMarkers: readonly {companyId: number; sourceType: string; sourceId: string}[];
  parentMarkers: readonly {sourceId: string}[];
};
function cents(value: Money): bigint {
  const text = value ?? "0";
  if (!/^\d+(?:\.\d{1,2}0*)?$/.test(text)) throw new Error("Original amount must be nonnegative and cent-exact");
  const [whole, fraction = ""] = text.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.slice(0,2).padEnd(2,"0"));
}
function money(value: bigint): string {
  return (value / 100n).toString() + "." + (value % 100n).toString().padStart(2,"0");
}
function signed(line: Line): bigint {
  const debit = cents(line.debitAmount), credit = cents(line.creditAmount);
  if ((debit === 0n) === (credit === 0n) ||
      (line.transactionCurrency !== null && line.transactionCurrency !== "USD") ||
      (line.baseDebitAmount !== null && cents(line.baseDebitAmount) !== debit) ||
      (line.baseCreditAmount !== null && cents(line.baseCreditAmount) !== credit) ||
      [line.ledgerAccountId,line.supplierId,line.bankAccountId,line.fixedAssetId,line.employeeId,line.customerId,line.factorySupplierId]
        .filter(id => id !== null).length !== 1) throw new Error("Original periodic voucher has unsupported lines");
  return debit - credit;
}
export function verifyLegacyPeriodicPurchase(
  d: Evidence, po: Po & {poNumber: string}, landed: string, asOf: string
) {
  const cutovers = d.inventoryCutovers.filter(c => c.companyId === po.companyId);
  if (cutovers.length !== 1 || cutovers[0].cutover !== null) throw new Error("Explicit absence of inventory cutover required");
  if (d.voucherRows.some(v => v.companyId === po.companyId && v.voucherNumber === "GIT-PO-" + po.id) ||
      d.postingMarkers.some(m => m.companyId === po.companyId && m.sourceType === "perpetual-po-git" && m.sourceId === String(po.id)))
    throw new Error("Historical GIT evidence must not be treated as periodic");
  if (po.currency !== "USD" || po.nativeLineCount !== null || po.historicalExchangeRate !== null ||
      !d.supplierMasters.some(s => s.id === po.supplierId && s.companyId === po.companyId) ||
      d.parentMarkers.some(m => m.sourceId === po.companyId + ":" + po.poNumber + ":parent-intercompany"))
    throw new Error("Foreign supplier, FX or legacy parent journal requires separate review");
  const gross = cents(landed);
  const original = d.voucherRows.filter(v => v.id === po.voucherId);
  const v = original[0];
  if (gross <= 0n || original.length !== 1 || !v || v.companyId !== po.companyId || v.voucherType !== "Purchase" ||
      v.currency !== "USD" || v.optional || v.deletedAt || v.reversalOfVoucherId || (v.effectiveDate ?? v.voucherDate) > asOf ||
      cents(v.totalAmount) !== gross || d.pos.filter(p => p.voucherId === v.id).length !== 1 ||
      d.voucherRows.some(r => r.reversalOfVoucherId === v.id && !r.deletedAt && !r.optional))
    throw new Error("Original periodic purchase voucher is missing, shared, reversed or mismatched");
  const purchases = d.ledgerMasters.filter(a => a.companyId === po.companyId && a.code === "PURCHASES" && a.active && !a.deletedAt);
  if (purchases.length !== 1) throw new Error("Unique original Purchases account required");
  const purchaseId = purchases[0].id;
  let freight = 0n;
  let freightId: number | null = null;
  if (po.freightPaidBy === "parent") {
    freight = cents(po.freight);
    freightId = po.freightParentAccountId;
    if (freight <= 0n || freight >= gross || po.freightOwnAccountId || !freightId || freightId === purchaseId ||
        !d.ledgerMasters.some(a => a.id === freightId && a.companyId === po.companyId && a.active && !a.deletedAt))
      throw new Error("Original parent freight credit requires exact same-company account proof");
  } else if (po.freightPaidBy !== "supplier" || po.freightOwnAccountId || po.freightParentAccountId) {
    throw new Error("Unsupported freight payer or account");
  }
  const lines = d.entries.filter(e => e.voucherId === v.id);
  if (lines.some(e => e.companyId !== po.companyId) || lines.length !== (freightId === null ? 2 : 3))
    throw new Error("Original periodic voucher has unexpected counterpart lines");
  const amounts = lines.map(line => ({line, amount: signed(line)}));
  const supplierCredit = gross - freight;
  if (!amounts.some(({line,amount}) => line.ledgerAccountId === purchaseId && amount === gross) ||
      !amounts.some(({line,amount}) => line.supplierId === po.supplierId && amount === -supplierCredit) ||
      (freightId !== null && !amounts.some(({line,amount}) => line.ledgerAccountId === freightId && amount === -freight)))
    throw new Error("Original periodic purchase and credit split do not reconcile");
  return {mode:"legacy-periodic" as const, purchaseVoucherId:v.id, purchaseAccountId:purchaseId,
    gross:money(gross), supplierCredit:money(supplierCredit), freightCredit:money(freight), freightAccountId:freightId,
    postingAuthorized:false as const};
}
