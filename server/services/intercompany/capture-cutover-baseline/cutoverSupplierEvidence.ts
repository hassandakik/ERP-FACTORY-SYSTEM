// Per-supplier balance evidence of the cutover baseline (see analyzeCutoverEvidence).
import type { collectCutoverDocuments } from "./collectCutoverDocuments";
import type { collectCutoverCompanyControls } from "../payment-core/collectCutoverCompanyControls";
import { exactAmount, supplierIdentityCandidates } from "../payment-core/cutoverAuditCore";
import { defined } from "@shared/defined";

type Documents = Awaited<ReturnType<typeof collectCutoverDocuments>>;
type Controls = Awaited<ReturnType<typeof collectCutoverCompanyControls>>;
type Supplier = Documents["supplierMasters"][number];
type EntryLine = Documents["entries"][number];
type VoucherRow = Documents["voucherRows"][number];
type Amount = ReturnType<typeof exactAmount>;
type CurrencyTotals = Map<string, { debit: Amount; credit: Amount }>;

export type CutoverIssue = {
  code: string;
  supplierId?: number;
  companyId?: number;
  voucherId?: number;
  detail: string;
};
export type SupplierEvidenceContext = {
  voucherById: Map<number, VoucherRow>;
  asOf: string;
  issues: CutoverIssue[];
  controls: Controls[];
  tagged: Map<number, EntryLine[]>;
  target: Supplier[];
  erpCompanyId: number;
};

/** Whether a supplier-tagged line counts in a posting company's balance at the cutover date. */
function countsForCompany(line: EntryLine, voucher: VoucherRow | undefined, companyId: number, asOf: string) {
  if (!voucher || line.companyId !== voucher.companyId || voucher.companyId !== companyId) return false;
  if (voucher.deletedAt || voucher.optional || (voucher.effectiveDate ?? voucher.voucherDate) > asOf) return false;
  return line.ledgerAccountId === null && line.bankAccountId === null && line.fixedAssetId === null;
}

/** A foreign-currency line without its native and historical base columns. */
function lacksFxEvidence(line: EntryLine, currency: string): boolean {
  return (
    currency !== "USD" &&
    (!line.historicalExchangeRate ||
      !line.rateConvention ||
      line.baseDebitAmount === null ||
      line.baseCreditAmount === null ||
      line.transactionDebitAmount === null ||
      line.transactionCreditAmount === null)
  );
}

function addCurrencyTotals(currencyTotals: CurrencyTotals, line: EntryLine, currency: string): void {
  const totals = currencyTotals.get(currency) ?? { debit: exactAmount("0"), credit: exactAmount("0") };
  totals.debit = totals.debit.plus(
    exactAmount(line.transactionDebitAmount ?? (currency === "USD" ? (line.debitAmount ?? "0") : "0"))
  );
  totals.credit = totals.credit.plus(
    exactAmount(line.transactionCreditAmount ?? (currency === "USD" ? (line.creditAmount ?? "0") : "0"))
  );
  currencyTotals.set(currency, totals);
}

/** Base movement and per-currency native totals of the counted lines; FX evidence gaps are issues. */
function countedLineTotals(ctx: SupplierEvidenceContext, owned: EntryLine[], supplierId: number, companyId: number) {
  let movement = exactAmount("0");
  let debit = exactAmount("0");
  let credit = exactAmount("0");
  const currencyTotals: CurrencyTotals = new Map();
  for (const line of owned) {
    const voucher = defined(ctx.voucherById.get(line.voucherId), "owned line voucher");
    const dr = exactAmount(line.baseDebitAmount ?? line.debitAmount ?? "0");
    const cr = exactAmount(line.baseCreditAmount ?? line.creditAmount ?? "0");
    movement = movement.plus(dr).minus(cr);
    debit = debit.plus(dr);
    credit = credit.plus(cr);
    const currency = (line.transactionCurrency ?? voucher.currency).toUpperCase();
    if (lacksFxEvidence(line, currency)) {
      ctx.issues.push({
        code: "unresolved-fx",
        supplierId,
        companyId,
        voucherId: voucher.id,
        detail: "Native and historical base evidence incomplete",
      });
    }
    addCurrencyTotals(currencyTotals, line, currency);
  }
  return { movement, debit, credit, currencyTotals };
}

/** Issues on a supplier's recomputed balance in one posting company. */
function pushBalanceIssues(
  issues: CutoverIssue[],
  row: { supplier: Supplier; companyId: number; recomputed: string; canonical: string; openingSideAssumed?: boolean }
): void {
  const { supplier, companyId, recomputed, canonical } = row;
  if (recomputed !== canonical)
    issues.push({
      code: "supplier-balance-mismatch",
      supplierId: supplier.id,
      companyId,
      detail: `Evidence ${recomputed}; canonical ${canonical}`,
    });
  if (row.openingSideAssumed)
    issues.push({
      code: "assumed-opening-side",
      supplierId: supplier.id,
      companyId,
      detail: "Opening side needs evidence",
    });
  if (
    companyId === supplier.companyId &&
    supplier.openingCurrency &&
    supplier.openingCurrency !== "USD" &&
    (!supplier.openingNativeAmount || !supplier.openingHistoricalRate || !supplier.openingBaseAmount)
  ) {
    issues.push({
      code: "unresolved-opening-fx",
      supplierId: supplier.id,
      companyId,
      detail: "Native supplier opening evidence incomplete",
    });
  }
}

/** A supplier's balance in one posting company, recomputed from the lines it counts. */
function supplierCompanyRow(ctx: SupplierEvidenceContext, supplier: Supplier, lines: EntryLine[], control: Controls) {
  const official = control.ledger.find((row) => row.kind === "supplier" && row.id === supplier.id);
  const opening = official?.masterOpening ?? "0.00";
  const owned = lines.filter((line) =>
    countsForCompany(line, ctx.voucherById.get(line.voucherId), control.companyId, ctx.asOf)
  );
  const { movement, debit, credit, currencyTotals } = countedLineTotals(ctx, owned, supplier.id, control.companyId);
  const recomputed = exactAmount(opening).plus(movement).toFixed(2);
  const canonical = official?.historicalBaseClosing ?? "0.00";
  const openingSideAssumed = official?.openingSideAssumed;
  pushBalanceIssues(ctx.issues, { supplier, companyId: control.companyId, recomputed, canonical, openingSideAssumed });
  return {
    companyId: control.companyId,
    opening,
    debit: debit.toFixed(6),
    credit: credit.toFixed(6),
    recomputed,
    canonical,
    evidenceLineIds: owned.map((line) => line.id),
    byCurrency: [...currencyTotals]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, totals]) => ({
        currency,
        debit: totals.debit.toFixed(6),
        credit: totals.credit.toFixed(6),
      })),
  };
}

/** One supplier master's tagged lines and balance in each posting company that holds evidence. */
export function supplierEvidenceRow(ctx: SupplierEvidenceContext, supplier: Supplier) {
  const lines = ctx.tagged.get(supplier.id) ?? [];
  for (const line of lines) {
    const voucher = ctx.voucherById.get(line.voucherId);
    if (!voucher || voucher.companyId !== line.companyId)
      ctx.issues.push({
        code: "supplier-entry-owner-mismatch",
        supplierId: supplier.id,
        companyId: line.companyId,
        voucherId: line.voucherId,
        detail: "Tagged supplier entry does not have matching original voucher ownership",
      });
  }
  const companyRows = ctx.controls
    .map((control) => supplierCompanyRow(ctx, supplier, lines, control))
    .filter((row) => row.companyId === supplier.companyId || row.evidenceLineIds.length || row.canonical !== "0.00");
  const total = companyRows.reduce((sum, row) => sum.plus(exactAmount(row.canonical)), exactAmount("0")).toFixed(2);
  return {
    supplierId: supplier.id,
    ownerCompanyId: supplier.companyId,
    name: supplier.name,
    code: supplier.code,
    balanceByPostingCompany: companyRows,
    total,
    taggedEntryIds: lines.map((line) => line.id),
    matchCandidates: supplier.companyId === ctx.erpCompanyId ? supplierIdentityCandidates(supplier, ctx.target) : [],
  };
}
