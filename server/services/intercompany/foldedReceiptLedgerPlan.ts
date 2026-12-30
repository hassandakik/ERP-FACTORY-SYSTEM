import { cents, requireCostEqual } from "./payment-core/tradeRevisionMath";
import { sumMoney } from "../../lib/money";

type Leg = {
  id: number;
  ledgerAccountId: number | null;
  supplierId: number | null;
  debit: string;
  credit: string;
};
type Voucher = {
  id: number;
  companyId: number;
  type: string;
  currency: string;
  date: string;
  optional: boolean;
  deleted: boolean;
  reversalOf: number | null;
  amount: string;
  sourceType: string;
  legs: Leg[];
};
type Revision = {
  id: number;
  kind: "line_edit" | "partial_return";
  foldedPartialReturnId?: number;
  amountBefore: string;
  amountAfter: string;
  postingDate: string;
  voucherIds: number[];
};
type Input = {
  sourceCompanyId: number;
  destinationCompanyId: number;
  sourcePurchaseId: number;
  destinationPurchaseId: number;
  activeReceiptVoucherId: number;
  landedCost: string;
  revisions: Revision[];
  vouchers: Voucher[];
};

function refuse(message: string): never {
  throw Error(message);
}
function legTarget(leg: Leg) {
  if ((leg.ledgerAccountId === null) === (leg.supplierId === null)) refuse("FOLDED_RETURN_LEDGER_TARGET_UNSUPPORTED");
  return leg.ledgerAccountId !== null ? "ledger:" + leg.ledgerAccountId : "supplier:" + leg.supplierId;
}
function checkedVoucher(voucher: Voucher) {
  if (voucher.currency !== "USD" || voucher.optional || voucher.deleted || voucher.reversalOf !== null)
    refuse("FOLDED_RETURN_VOUCHER_NOT_ACTIVE_IDENTITY_USD");
  if (!voucher.legs.length) refuse("FOLDED_RETURN_VOUCHER_EMPTY");
  for (const leg of voucher.legs) {
    legTarget(leg);
    const debit = cents(leg.debit);
    const credit = cents(leg.credit);
    if (debit.lt(0) || credit.lt(0) || debit.isZero() === credit.isZero())
      refuse("FOLDED_RETURN_LEDGER_SIDE_UNSUPPORTED");
  }
  const debit = sumMoney(voucher.legs.map((leg) => leg.debit));
  requireCostEqual("Folded journal balance", debit, sumMoney(voucher.legs.map((leg) => leg.credit)));
  requireCostEqual("Folded journal total", debit, cents(voucher.amount));
  return voucher;
}
function voucherById(input: Input, id: number) {
  const rows = input.vouchers.filter((row) => row.id === id);
  if (rows.length !== 1) refuse("FOLDED_RETURN_VOUCHER_MEMBERSHIP_CHANGED");
  return checkedVoucher(rows[0]);
}
function originalPair(voucher: Voucher, companyId: number, type: string, sourceType: string) {
  if (
    voucher.companyId !== companyId ||
    voucher.type !== type ||
    voucher.sourceType !== sourceType ||
    voucher.legs.length !== 2
  )
    refuse("FOLDED_RETURN_ORIGINAL_VOUCHER_UNSUPPORTED");
  const debit = voucher.legs.find((leg) => cents(leg.debit).gt(0));
  const credit = voucher.legs.find((leg) => cents(leg.credit).gt(0));
  if (!debit || !credit) refuse("FOLDED_RETURN_ORIGINAL_PAIR_UNSUPPORTED");
  return { debit: legTarget(debit), credit: legTarget(credit), amount: cents(voucher.amount) };
}
function verifyFold(revision: Revision, pending: Revision | undefined, running: ReturnType<typeof cents>) {
  if (
    !pending ||
    revision.kind !== "line_edit" ||
    revision.foldedPartialReturnId !== pending.id ||
    revision.voucherIds.length !== 1 ||
    revision.postingDate !== pending.postingDate
  )
    refuse("FOLDED_RETURN_REVISION_CHAIN_UNSUPPORTED");
  requireCostEqual("Folded return gross", cents(revision.amountBefore), cents(pending.amountBefore));
  requireCostEqual("Folded return net", cents(revision.amountAfter), running);
}
function verifyUnfoldedRevision(revision: Revision, running: ReturnType<typeof cents>, pending: Revision | undefined) {
  if (pending) refuse("FOLDED_RETURN_UNFOLDED_REVISION");
  requireCostEqual("Folded revision opening", running, cents(revision.amountBefore));
  const next = cents(revision.amountAfter);
  if (revision.kind === "partial_return") {
    if (revision.voucherIds.length !== 2 || next.gte(cents(revision.amountBefore)))
      refuse("FOLDED_RETURN_REVISION_CHAIN_UNSUPPORTED");
    return revision;
  }
  if (![2, 4].includes(revision.voucherIds.length)) refuse("FOLDED_RETURN_REVISION_CHAIN_UNSUPPORTED");
  return undefined;
}
function verifyRevisionChain(input: Input, originalAmount: ReturnType<typeof cents>) {
  let running = originalAmount;
  let pending: Revision | undefined;
  let sawFold = false;
  const ids: number[] = [];
  for (const revision of input.revisions) {
    if (revision.foldedPartialReturnId !== undefined) {
      verifyFold(revision, pending, running);
      pending = undefined;
      sawFold = true;
    } else {
      pending = verifyUnfoldedRevision(revision, running, pending);
      running = cents(revision.amountAfter);
    }
    ids.push(...revision.voucherIds);
  }
  if (pending || !sawFold) refuse("FOLDED_RETURN_REVISION_CHAIN_UNSUPPORTED");
  requireCostEqual("Folded final landed cost", running, cents(input.landedCost));
  return ids;
}
function verificationRows(input: Input, ids: number[]) {
  const all = [input.sourcePurchaseId, input.destinationPurchaseId, input.activeReceiptVoucherId, ...ids];
  if (new Set(all).size !== all.length || all.length !== input.vouchers.length)
    refuse("FOLDED_RETURN_VOUCHER_MEMBERSHIP_CHANGED");
  const checked = all.map((id) => voucherById(input, id));
  const legs = checked.flatMap((voucher) => voucher.legs.map((leg) => leg.id));
  if (new Set(legs).size !== legs.length) refuse("FOLDED_RETURN_DUPLICATE_LEDGER_ENTRY");
  return checked.slice(3);
}
const revisionSourceTypes = new Set([
  "ic-phase3-source-adjustment",
  "ic-phase3-source-sale",
  "ic-phase3-source-cost",
  "ic-phase3-destination-git",
  "ic-partial-return-source",
  "ic-partial-return-destination",
  "ic-return-reopen-git",
]);
function verifyRevisionVoucher(voucher: Voucher, input: Input) {
  if (
    voucher.type !== "Journal" ||
    !revisionSourceTypes.has(voucher.sourceType) ||
    ![input.sourceCompanyId, input.destinationCompanyId].includes(voucher.companyId)
  )
    refuse("FOLDED_RETURN_REVISION_VOUCHER_UNSUPPORTED");
}
function verifyNet(vouchers: Voucher[], original: ReturnType<typeof originalPair>, amount: string) {
  const net = new Map<string, ReturnType<typeof cents>>();
  for (const { legs } of vouchers) {
    for (const leg of legs) {
      const target = legTarget(leg);
      net.set(target, (net.get(target) ?? cents(0)).plus(cents(leg.debit)).minus(cents(leg.credit)));
    }
  }
  requireCostEqual("Folded net debit", net.get(original.debit) ?? cents(0), cents(amount));
  requireCostEqual("Folded net credit", net.get(original.credit) ?? cents(0), cents(amount).negated());
  net.delete(original.debit);
  net.delete(original.credit);
  if ([...net.values()].some((value) => !value.isZero())) refuse("FOLDED_RETURN_NONZERO_CLEARING_ACCOUNT");
}

/** Read-only qualification of completed, uncompacted revision journals.
 * The active replacement receipt is kept at its exact cost; no stock replay
 * or write authorization is implied. Historical dates and payment boundaries
 * must be verified by the transactional caller before any eventual apply. */
export function planFoldedReceiptLedgerCompaction(input: Input) {
  if (input.sourceCompanyId === input.destinationCompanyId || cents(input.landedCost).lte(0))
    refuse("FOLDED_RETURN_INVALID_COMPANY_OR_COST");
  const source = voucherById(input, input.sourcePurchaseId);
  const destination = voucherById(input, input.destinationPurchaseId);
  const receipt = voucherById(input, input.activeReceiptVoucherId);
  const left = originalPair(source, input.sourceCompanyId, "Purchase", "ic-container-source-purchase");
  const right = originalPair(destination, input.destinationCompanyId, "Purchase", "ic-container-destination");
  const stock = originalPair(receipt, input.destinationCompanyId, "Journal", "ic-phase5-destination-receipt");
  requireCostEqual("Original purchase pair", left.amount, right.amount);
  requireCostEqual("Active replacement receipt", stock.amount, cents(input.landedCost));
  if (
    stock.credit !== right.debit ||
    stock.debit === right.credit ||
    !stock.debit.startsWith("ledger:") ||
    !right.credit.startsWith("supplier:") ||
    !left.credit.startsWith("supplier:") ||
    !left.debit.startsWith("ledger:")
  )
    refuse("FOLDED_RETURN_ORIGINAL_LEDGER_TARGET_UNSUPPORTED");
  const ids = verifyRevisionChain(input, left.amount);
  const candidates = verificationRows(input, ids);
  candidates.forEach((voucher) => verifyRevisionVoucher(voucher, input));
  verifyNet([source, ...candidates.filter((row) => row.companyId === source.companyId)], left, input.landedCost);
  verifyNet(
    [destination, ...candidates.filter((row) => row.companyId === destination.companyId)],
    right,
    input.landedCost
  );
  return {
    originalPurchases: [source.id, destination.id].map((voucherId) => ({
      voucherId,
      targetAmount: cents(input.landedCost).toFixed(2),
    })),
    activeReceiptVoucherId: receipt.id,
    retireVoucherIds: ids,
    createsVouchers: false,
    changesStock: false,
    applyAvailable: false,
  };
}
