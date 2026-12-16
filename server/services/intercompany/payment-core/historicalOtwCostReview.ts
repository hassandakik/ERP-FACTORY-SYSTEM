import { exactAmount } from "./cutoverAuditCore";
import { historicalStockAssignments } from "./historicalOtwStockMapping";
import { verifyOriginalOtwCapitalization } from "./historicalOtwCapitalization";
import { verifyLegacyPeriodicPurchase, verifyLegacySubsidiaryPurchase } from "./historicalPeriodicPurchaseEvidence";
import { lineTotal } from "./tradeRevisionMath";
import { exactHistoricalPoCost, historicalParentProofProposal } from "./historicalOtwPoCostEvidence";
import {
  historicalLedger,
  type CostState,
  type HistoricalOtwConfirmation,
  type HistoricalOtwReviewContext,
  type PoScope,
} from "./historicalOtwContainerReview";

type Cost = ReturnType<typeof exactHistoricalPoCost>;
type ParentProof = NonNullable<HistoricalOtwConfirmation["parentProof"]>;

const sortedIds = (ids: number[] | undefined) =>
  ids
    ?.slice()
    .sort((a, b) => a - b)
    .join(",");

function correctionChainMismatch(confirmation: HistoricalOtwConfirmation | undefined, proposal: ParentProof | null) {
  return (
    confirmation?.parentProof &&
    (confirmation.parentProof.localCorrectionVoucherIds?.length ?? 0) > 1 &&
    (!proposal ||
      sortedIds(proposal.localCorrectionVoucherIds) !== sortedIds(confirmation.parentProof.localCorrectionVoucherIds))
  );
}

function reviewChildParentProof(ctx: HistoricalOtwReviewContext, po: PoScope["po"], cost: Cost, state: CostState) {
  state.parentProofProposal = historicalParentProofProposal(
    ctx.d,
    po,
    ctx.phase2Parents.get(po.id),
    ctx.erp,
    cost.landed,
    ctx.postingDate,
    "Unapproved original parent and container-specific accounting evidence"
  );
  const proposal = state.parentProofProposal;
  const { confirmation } = state;
  if (confirmation && !confirmation.parentProof && ctx.matchedParentReview && proposal)
    state.confirmation = { ...confirmation, parentProof: { ...proposal, evidence: ctx.matchedParentReview } };
  if (correctionChainMismatch(state.confirmation, proposal))
    throw new Error(
      "Reviewed local correction journals must match the unique original container-specific correction chain"
    );
}

function assertOriginalPoLines(ctx: HistoricalOtwReviewContext, po: PoScope["po"], cost: Cost) {
  const lines = ctx.d.lines.filter((l) => l.line.poId === po.id);
  if (
    !lines.length ||
    lines.some(
      ({ line }) =>
        line.nativeRate !== null ||
        line.nativeLineTotal !== null ||
        !lineTotal(line.quantity, line.rate).eq(exactAmount(line.lineTotal))
    )
  )
    throw new Error("Original PO line totals do not reconcile");
  const goods = lines.reduce((s, { line }) => s.plus(exactAmount(line.lineTotal)), exactAmount("0"));
  if (!goods.eq(exactAmount(cost.goods))) throw new Error("Goods total differs from original PO");
}

function assertContainerCharges(ctx: HistoricalOtwReviewContext, scope: PoScope, cost: Cost) {
  const { c, containerId } = scope;
  if (
    !c ||
    !exactAmount(c.itemsTotal ?? "0").eq(exactAmount(cost.goods)) ||
    !exactAmount(c.chargesTotal ?? "0").eq(exactAmount(cost.charges)) ||
    !exactAmount(c.grandTotal ?? "0").eq(exactAmount(cost.landed))
  )
    throw new Error("Container and PO totals do not reconcile");
  const charges = ctx.d.charges.filter((r) => r.containerId === containerId);
  // Extra charge ledgers may have been paid outside the PO; no guessing.
  if (
    charges.some((r) => r.ledgerAccountId !== null) ||
    charges.reduce((s, r) => s.plus(exactAmount(r.amount)), exactAmount("0")).eq(exactAmount(cost.charges)) === false
  )
    throw new Error("Separate container charges do not match confirmed PO cost");
}

function confirmedLandedCost(confirmation: HistoricalOtwConfirmation | undefined, cost: Cost) {
  if (
    !confirmation ||
    confirmation.evidence.trim().length < 8 ||
    confirmation.evidence.length > 2000 ||
    !exactAmount(confirmation.cost).eq(exactAmount(cost.landed))
  )
    throw new Error("Explicit landed cost and documentary evidence are required");
  return confirmation;
}

/** Prefer existing, exact GIT evidence. Absence of an inventory cutover
 * alone does not disprove a direct GIT posting. */
function tryOriginalCapitalization(ctx: HistoricalOtwReviewContext, scope: PoScope, cost: Cost, state: CostState) {
  let gitFailure: unknown;
  const gitAccountId = scope.policy?.destinationGitAccountId;
  if (!scope.child && gitAccountId) {
    try {
      state.capitalization = verifyOriginalOtwCapitalization(
        ctx.d,
        scope.po,
        gitAccountId,
        cost.landed,
        ctx.postingDate
      );
    } catch (error) {
      gitFailure = error;
    }
  }
  return gitFailure;
}

function periodicPurchaseBasis(ctx: HistoricalOtwReviewContext, po: PoScope["po"]) {
  const { d } = ctx;
  return (
    d.inventoryCutovers.some((x) => x.companyId === po.companyId && x.cutover === null) &&
    !d.voucherRows.some((v) => v.companyId === po.companyId && v.voucherNumber === "GIT-PO-" + po.id) &&
    !d.postingMarkers.some(
      (m) => m.companyId === po.companyId && m.sourceType === "perpetual-po-git" && m.sourceId === String(po.id)
    )
  );
}

type BasisInput = { scope: PoScope; cost: Cost; confirmation: HistoricalOtwConfirmation; reasons: string[] };

function recordPeriodicEvidence(ctx: HistoricalOtwReviewContext, input: BasisInput, state: CostState) {
  const { scope, cost, confirmation, reasons } = input;
  const { po } = scope;
  const periodicEvidence = scope.child
    ? verifyLegacySubsidiaryPurchase(
        ctx.d,
        po,
        ctx.erp,
        cost.landed,
        ctx.postingDate,
        confirmation.parentProof,
        ctx.phase2Parents.get(po.id)
      )
    : verifyLegacyPeriodicPurchase(ctx.d, po, cost.landed, ctx.postingDate);
  state.periodicEvidence = periodicEvidence;
  if (periodicEvidence.mode === "legacy-subsidiary-periodic" && periodicEvidence.needsExplicitParentProof)
    reasons.push("original-parent-journal-and-account-confirmation-required");
  if (!historicalLedger(ctx.d, periodicEvidence.purchaseAccountId, scope.destination, /expense|cost/i))
    reasons.push("periodic-purchases-account-mapping-unavailable");
}

function resolveAccountingBasis(ctx: HistoricalOtwReviewContext, input: BasisInput, state: CostState) {
  const { scope, reasons } = input;
  const { po } = scope;
  const gitFailure = tryOriginalCapitalization(ctx, scope, input.cost, state);
  if (state.capitalization) {
    if (po.freightPaidBy !== "supplier" || po.freightOwnAccountId || po.freightParentAccountId)
      reasons.push("capitalized-freight-account-review");
  } else if (periodicPurchaseBasis(ctx, po)) recordPeriodicEvidence(ctx, input, state);
  else if (gitFailure) throw gitFailure;
  else reasons.push("original-accounting-basis-unresolved");
}

function reviewOriginalCost(ctx: HistoricalOtwReviewContext, scope: PoScope, state: CostState, reasons: string[]) {
  const cost = exactHistoricalPoCost(scope.po);
  state.cost = cost;
  if (scope.child) reviewChildParentProof(ctx, scope.po, cost, state);
  assertOriginalPoLines(ctx, scope.po, cost);
  assertContainerCharges(ctx, scope, cost);
  const confirmation = confirmedLandedCost(state.confirmation, cost);
  resolveAccountingBasis(ctx, { scope, cost, confirmation, reasons }, state);
}

/** Cost, accounting basis and stock evidence for one original PO. Failures become hold reasons. */
export function reviewOriginalPoEvidence(
  ctx: HistoricalOtwReviewContext,
  scope: PoScope,
  state: CostState,
  reasons: string[]
) {
  try {
    reviewOriginalCost(ctx, scope, state, reasons);
  } catch (error) {
    reasons.push(error instanceof Error ? error.message : "Cost evidence unresolved");
  }
  try {
    state.stock = historicalStockAssignments(
      ctx.d,
      scope.po.id,
      scope.destination,
      ctx.properties,
      ctx.stockOverrides,
      ctx.preserveDistinctCodes
    );
  } catch (error) {
    reasons.push(error instanceof Error ? error.message : "Stock mapping unresolved");
  }
}
