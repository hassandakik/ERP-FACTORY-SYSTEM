// Extracted from ./prepareHistoricalOtwPlan.ts
import {
  containerHoldReasons,
  containerScope,
  emptyCostState,
  originalPoReasons,
  postingScopeReasons,
  type ContainerScope,
  type CostState,
  type HistoricalOtwReviewContext,
} from "./historicalOtwContainerReview";
import { reviewOriginalPoEvidence } from "./historicalOtwCostReview";

type OtwRowParts = {
  scope: ContainerScope;
  pos: HistoricalOtwReviewContext["d"]["pos"][number][];
  po: HistoricalOtwReviewContext["d"]["pos"][number] | null;
  state: CostState;
  reasons: string[];
};

function historicalOtwRow(ctx: HistoricalOtwReviewContext, parts: OtwRowParts) {
  const { scope, pos, po, state } = parts;
  const { confirmation } = state;
  return {
    containerId: scope.containerId,
    destinationCompanyId: scope.destination,
    containerNumber: scope.c?.containerNumber ?? null,
    originalPoIds: pos.map((p) => p.id),
    originalSupplierId: po?.supplierId ?? null,
    originalPoNumber: po?.poNumber ?? null,
    sourcePoNumber: po ? (ctx.sourceNumbers.get(po.id) ?? po.poNumber) : null,
    policyId: scope.policy?.id ?? null,
    policyVersion: scope.policy?.version ?? null,
    cost: state.cost,
    capitalization: state.capitalization,
    periodicEvidence: state.periodicEvidence,
    stock: state.stock,
    parentProofProposal: state.parentProofProposal,
    confirmation: confirmation ? { ...confirmation, evidence: confirmation.evidence.trim() } : null,
    heldReasons: [...new Set(parts.reasons)].sort(),
  };
}

export function reviewHistoricalOtwContainer(ctx: HistoricalOtwReviewContext, containerId: number) {
  const reasons: string[] = [];
  const scope = containerScope(ctx, containerId);
  const pos = ctx.d.pos.filter((p) => p.containerId === containerId);
  const po = pos.length === 1 ? pos[0] : null;
  const state = emptyCostState(ctx.confirmations.get(containerId));
  containerHoldReasons(ctx, scope, reasons);
  if (!po) reasons.push("multi-or-missing-po-group-needs-separate-mapping");
  postingScopeReasons(ctx, scope, reasons);
  if (po) {
    originalPoReasons(ctx, { ...scope, po }, reasons);
    reviewOriginalPoEvidence(ctx, { ...scope, po }, state, reasons);
  }
  return historicalOtwRow(ctx, { scope, pos, po, state, reasons });
}
