import { defined } from "@shared/defined";
import { cents, requireCostEqual } from "./payment-core/tradeRevisionMath";
import { sumMoney } from "../../lib/money";
import type { Diagnostic } from "./partialReturnReplayQualification";

type Leg = Diagnostic["financial"]["ledger"][number];
type Money = ReturnType<typeof cents>;
type Financial = Diagnostic["financial"];
type OriginalPair = { debit: Leg; credit: Leg; amount: Money };

const refusal = (message: string): never => {
  throw Error(message);
};
function exactlyOne<T>(rows: T[], message: string): T {
  if (rows.length !== 1) refusal(message);
  return rows[0];
}
function ownedLeg(leg: Leg, companyId: number) {
  if (leg.companyId !== companyId || leg.optional || leg.deletedAt || leg.reversalOf !== null)
    refusal("AMENDMENT_VOUCHER_NOT_ACTIVE");
}
function ledger(f: Financial, id: number, companyId: number) {
  const rows = f.ledger.filter((row) => row.voucherId === id);
  if (!rows.length) refusal("AMENDMENT_VOUCHER_MISSING");
  rows.forEach((row) => ownedLeg(row, companyId));
  return rows;
}
function pair(rows: Leg[]): OriginalPair {
  if (rows.length !== 2) refusal("AMENDMENT_PAIR_LEGS_AMBIGUOUS");
  const debit = exactlyOne(
    rows.filter((row) => cents(row.debit ?? "0").gt(0) && cents(row.credit ?? "0").isZero()),
    "AMENDMENT_DEBIT_MISSING"
  );
  const credit = exactlyOne(
    rows.filter((row) => cents(row.credit ?? "0").gt(0) && cents(row.debit ?? "0").isZero()),
    "AMENDMENT_CREDIT_MISSING"
  );
  const amount = cents(debit.debit ?? "0");
  requireCostEqual("Amendment pair", amount, cents(credit.credit ?? "0"));
  return { debit, credit, amount };
}
function targetMatches(a: Leg, b: Leg) {
  if (a.ledgerAccountId !== b.ledgerAccountId || a.supplierId !== b.supplierId) refusal("AMENDMENT_TARGET_MISMATCH");
}
function verifyDelta(actual: OriginalPair, original: OriginalPair, delta: Money) {
  const positive = delta.gte(0);
  targetMatches(actual.debit, positive ? original.debit : original.credit);
  targetMatches(actual.credit, positive ? original.credit : original.debit);
  requireCostEqual("Amendment delta", actual.amount, delta.abs());
}
function requireExactDate(rows: Leg[], date: string) {
  if (rows.some((row) => row.voucherDate !== date)) refusal("AMENDMENT_HISTORICAL_DATE_MISMATCH");
}
function requireSupportedPaymentBoundary(d: Diagnostic) {
  if (d.financial.closedPeriods.length) refusal("AMENDMENT_ACCOUNTING_PERIOD_CLOSED");
  if (d.financial.payments.length) refusal("AMENDMENT_LINKED_PAYMENT_REPLAY_REQUIRED");
  const keys = d.financial.revision.rows.map((row) => "ic-trade-revision:" + row.id);
  if (
    keys.length !== d.financial.revision.audits.length ||
    keys.some((key) => d.financial.revision.audits.filter((audit) => audit.eventKey === key).length !== 1)
  )
    refusal("AMENDMENT_REVISION_AUDIT_INCOMPLETE");
  for (const audit of d.financial.revision.audits) {
    const released = audit.releasedCredit as { released?: string; details?: unknown[] } | null;
    if (!released || released.released !== "0.00" || !Array.isArray(released.details) || released.details.length)
      refusal("AMENDMENT_RELEASED_CREDIT_UNVERIFIED");
  }
}
function verifyOriginalPairs(d: Diagnostic) {
  const [source, destination] = d.companyIds;
  const [receiptId, destinationId, sourceId] = d.financial.originalIds;
  if (!receiptId || !destinationId || !sourceId) refusal("AMENDMENT_ORIGINAL_VOUCHERS_MISSING");
  const sourceRows = ledger(d.financial, sourceId, source);
  const destinationRows = ledger(d.financial, destinationId, destination);
  const receiptRows = ledger(d.financial, receiptId, destination);
  requireExactDate([...sourceRows, ...destinationRows, ...receiptRows], d.originalPostingDate);
  const sourcePair = pair(sourceRows);
  const destinationPair = pair(destinationRows);
  const receiptPair = pair(receiptRows);
  targetMatches(receiptPair.credit, destinationPair.debit);
  requireCostEqual("Paired original purchase", sourcePair.amount, destinationPair.amount);
  requireCostEqual("Original receipt landed cost", receiptPair.amount, cents(d.plan.landedBefore));
  return { sourcePair, destinationPair, receiptPair, sourceId, destinationId, receiptId };
}
type Original = ReturnType<typeof verifyOriginalPairs>;
/** Net all verified technical clearing legs; only the original source receivable and payable may remain. */
function sourceTarget(row: Leg): string {
  const target =
    row.ledgerAccountId != null
      ? "ledger:" + row.ledgerAccountId
      : row.supplierId != null
        ? "supplier:" + row.supplierId
        : null;
  if (target === null) throw Error("AMENDMENT_PRIOR_UNKNOWN_TARGET");
  if (row.ledgerAccountId != null && row.supplierId != null) refusal("AMENDMENT_PRIOR_MIXED_TARGET");
  return target;
}
function sourceNet(rows: Leg[]) {
  const balances = new Map<string, Money>();
  for (const row of rows) {
    const target = sourceTarget(row);
    balances.set(target, (balances.get(target) ?? cents(0)).plus(row.debit ?? "0").minus(row.credit ?? "0"));
  }
  return balances;
}
function verifyNettedSourceDelta(rows: Leg[], original: OriginalPair, delta: Money) {
  const balances = sourceNet(rows);
  const debitKey = "ledger:" + original.debit.ledgerAccountId;
  const creditKey = "supplier:" + original.credit.supplierId;
  requireCostEqual("Prior net receivable", balances.get(debitKey) ?? cents(0), delta);
  requireCostEqual("Prior net payable", balances.get(creditKey) ?? cents(0), delta.negated());
  balances.delete(debitKey);
  balances.delete(creditKey);
  if ([...balances.values()].some((value) => !value.isZero())) refusal("AMENDMENT_PRIOR_CLEARING_NOT_ZERO");
}
function verifyPriorChain(d: Diagnostic, original: Original) {
  let running = original.sourcePair.amount;
  const prior = d.financial.revision.rows.filter((row) => row.kind !== "partial_return");
  const supersede: number[] = [];
  for (const revision of prior) {
    if (
      revision.kind !== "line_edit" ||
      revision.state !== "completed" ||
      ![2, 4].includes(revision.postedVoucherIds.length)
    )
      refusal("AMENDMENT_PRIOR_REVISION_UNSUPPORTED");
    requireCostEqual("Prior revision before", running, cents(revision.amountBefore));
    const next = cents(revision.amountAfter);
    const delta = next.minus(running);
    const [source, destination] = d.companyIds;
    const destId = defined(revision.postedVoucherIds.at(-1), "destination voucher of the revision");
    const sourceIds = revision.postedVoucherIds.slice(0, -1);
    const sourceLegs = sourceIds.flatMap((id) => ledger(d.financial, id, source));
    const destinationLegs = ledger(d.financial, destId, destination);
    requireExactDate([...sourceLegs, ...destinationLegs], d.originalPostingDate);
    for (const id of sourceIds) {
      const rows = sourceLegs.filter((row) => row.voucherId === id);
      requireCostEqual(
        "Prior source voucher balance",
        sumMoney(rows.map((row) => row.debit)),
        sumMoney(rows.map((row) => row.credit))
      );
    }
    verifyNettedSourceDelta(sourceLegs, original.sourcePair, delta);
    verifyDelta(pair(destinationLegs), original.destinationPair, delta);
    supersede.push(...revision.postedVoucherIds);
    running = next;
  }
  requireCostEqual("Prior chain landed cost", running, cents(d.plan.landedBefore));
  return supersede;
}
function verifyReturnDestination(d: Diagnostic, original: Original, id: number) {
  const rows = ledger(d.financial, id, d.companyIds[1]);
  const supplier = exactlyOne(
    rows.filter((row) => row.supplierId === original.destinationPair.credit.supplierId),
    "AMENDMENT_RETURN_SUPPLIER_MISSING"
  );
  targetMatches(supplier, original.destinationPair.credit);
  const stock = exactlyOne(
    rows.filter((row) => row.ledgerAccountId === original.receiptPair.debit.ledgerAccountId),
    "AMENDMENT_RETURN_INVENTORY_MISSING"
  );
  targetMatches(stock, original.receiptPair.debit);
  requireCostEqual("Return supplier", cents(supplier.debit ?? "0"), cents(d.partial.totalCredit));
  requireCostEqual("Return stock credit", cents(stock.credit ?? "0"), cents(d.partial.inventoryRelief));
  requireCostEqual("Return balance", sumMoney(rows.map((row) => row.debit)), sumMoney(rows.map((row) => row.credit)));
  const variance = rows.filter((row) => row.id !== supplier.id && row.id !== stock.id);
  const expected = cents(d.partial.inventoryRelief).minus(d.partial.totalCredit);
  if (expected.isZero() && variance.length) refusal("AMENDMENT_RETURN_VARIANCE_UNEXPECTED");
  if (!expected.isZero()) {
    const leg = exactlyOne(variance, "AMENDMENT_RETURN_VARIANCE_AMBIGUOUS");
    requireCostEqual("Return variance", cents(leg.debit ?? "0").minus(cents(leg.credit ?? "0")), expected);
  }
}
function verifyReturn(d: Diagnostic, original: Original) {
  const [sourceId, destinationId] = d.partial.voucherIds;
  if (d.partial.voucherIds.length !== 2) refusal("AMENDMENT_RETURN_VOUCHERS_AMBIGUOUS");
  verifyDelta(
    pair(ledger(d.financial, sourceId, d.companyIds[0])),
    original.sourcePair,
    cents(d.partial.totalCredit).negated()
  );
  verifyReturnDestination(d, original, destinationId);
  return [sourceId, destinationId];
}
/** Plans exact restatement and supersession only; no writes or apply authority. */
export function planPartialReturnLedgerAmendment(d: Diagnostic) {
  requireSupportedPaymentBoundary(d);
  const original = verifyOriginalPairs(d);
  const prior = verifyPriorChain(d, original);
  const returned = verifyReturn(d, original);
  const target = cents(d.plan.landedAfter);
  const registered = [...prior, ...returned];
  if (new Set(registered).size !== registered.length) refusal("AMENDMENT_SUPERSESSION_DUPLICATED");
  return {
    postingDate: d.originalPostingDate,
    originalVouchers: [original.sourceId, original.destinationId, original.receiptId].map((voucherId) => ({
      voucherId,
      targetAmount: target.toFixed(2),
    })),
    supersedeVoucherIds: registered,
    netSourcePayable: target.toFixed(2),
    netDestinationPayable: target.toFixed(2),
    unchangedCash: true,
    applyAvailable: false,
  };
}
