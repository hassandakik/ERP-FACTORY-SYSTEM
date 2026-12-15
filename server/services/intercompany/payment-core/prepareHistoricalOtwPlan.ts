import { auditDigest, exactAmount, validCutoverDate } from "./cutoverAuditCore";
import {
  prepareSupplierTransferPlan,
  type CutoverBaseline,
  type SupplierTransferRequest,
} from "./supplierTransferPlan";
import { type HistoricalStockOverride } from "./historicalOtwStockMapping";
import { type HistoricalParentProof } from "./historicalPeriodicPurchaseEvidence";
import { planHistoricalSourcePoNumbers } from "./historicalSourcePoNumbers";
import { projectHistoricalGroupBridge } from "./historicalGroupBridge";
import { reviewRetainedPartnerSuppliers, type RetainedPartnerDecision } from "./retainedPartnerSuppliers";
import { selectHistoricalGroupScope } from "./historicalLifecyclePolicy";
import { unresolvedRetainedPartnerPoIds } from "./receivedPartnerHistory";
import { defined } from "@shared/defined";
import { holdHistoricalGroupConflicts } from "./historicalOtwGroupConflicts";
import { exactHistoricalPoCost, historicalParentProofProposal } from "./historicalOtwPoCostEvidence";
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

export { exactHistoricalPoCost, historicalParentProofProposal };

export type HistoricalOtwRequest = SupplierTransferRequest & {
  containerIds: number[];
  fullGroup?: boolean;
  retainedPartnerSuppliers?: RetainedPartnerDecision[];
  stockIdentityMode?: "preserve-original-identities";
  sourcePoNumberMode?: "preserve-original-identities";
  matchedParentEvidenceReview?: string;
  stockMappings?: HistoricalStockOverride[];
  confirmations: Array<{ containerId: number; cost: string; evidence: string; parentProof?: HistoricalParentProof }>;
};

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

function reviewHistoricalOtwContainer(ctx: HistoricalOtwReviewContext, containerId: number) {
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

function validatedMatchedParentReview(request: HistoricalOtwRequest) {
  const matchedParentReview = request.matchedParentEvidenceReview?.trim();
  if (
    request.matchedParentEvidenceReview !== undefined &&
    (!matchedParentReview || matchedParentReview.length < 8 || matchedParentReview.length > 2000)
  )
    throw new Error("Document the explicit review of original parent evidence");
  return matchedParentReview;
}

function validatedContainerIds(request: HistoricalOtwRequest) {
  const ids = [...new Set(request.containerIds)].sort((a, b) => a - b);
  if (
    !ids.length ||
    ids.length !== request.containerIds.length ||
    ids.length > 200 ||
    ids.some((id) => !Number.isSafeInteger(id) || id <= 0)
  )
    throw new Error("Choose 1–200 distinct canonical containers");
  return ids;
}

function validatedConfirmations(request: HistoricalOtwRequest, ids: number[]) {
  const confirmations = new Map(request.confirmations.map((c) => [c.containerId, c]));
  const priorNumbers = request.confirmations.flatMap((c) =>
    c.parentProof?.previousContainerNumber === undefined
      ? []
      : [c.parentProof.previousContainerNumber.trim().toUpperCase()]
  );
  if (new Set(priorNumbers).size !== priorNumbers.length)
    throw new Error("A reviewed previous container number cannot be shared across selected POs");
  if (
    confirmations.size !== request.confirmations.length ||
    request.confirmations.some((c) => !ids.includes(c.containerId))
  )
    throw new Error("Cost evidence must identify a selected container once");
  return confirmations;
}

function validatedStockOverrides(request: HistoricalOtwRequest) {
  const stockOverrides = new Map<number, HistoricalStockOverride>();
  for (const override of request.stockMappings ?? []) {
    if (
      stockOverrides.has(override.sourceStockItemId) ||
      !Number.isSafeInteger(override.sourceStockItemId) ||
      override.sourceStockItemId <= 0
    )
      throw new Error("Unknown or repeated reviewed article mapping");
    stockOverrides.set(override.sourceStockItemId, override);
  }
  if (stockOverrides.size > 3000) throw new Error("Too many reviewed article mappings");
  return stockOverrides;
}

function validatedOtwSelection(request: HistoricalOtwRequest) {
  const matchedParentReview = validatedMatchedParentReview(request);
  const ids = validatedContainerIds(request);
  const confirmations = validatedConfirmations(request, ids);
  const stockOverrides = validatedStockOverrides(request);
  return { matchedParentReview, ids, confirmations, stockOverrides };
}

export function prepareHistoricalOtwPlan(
  baseline: CutoverBaseline,
  request: HistoricalOtwRequest,
  priorSupplierIds: readonly number[] = [],
  priorContainerIds: readonly number[] = []
) {
  if (baseline.digest !== request.baselineDigest) throw new Error("Stale OTW baseline");
  if (!validCutoverDate(request.postingDate) || request.postingDate !== baseline.data.asOf)
    throw new Error("Posting date differs from reviewed baseline");
  const data = baseline.data,
    d = data.documents,
    erp = data.erpCompanyId,
    properties = data.propertiesCompanyId;
  const { matchedParentReview, ids, confirmations, stockOverrides } = validatedOtwSelection(request);
  // Preserving distinct originals does not equate a display name with an article identity.
  // Primary codes and aliases still share the same unambiguous Properties namespace.
  const preserveDistinctCodes = request.stockIdentityMode === "preserve-original-identities";
  const selectedPoIds = new Set(d.pos.filter((po) => ids.includes(po.containerId)).map((po) => po.id));
  const selectedStockIds = new Set(
    d.lines.filter((r) => selectedPoIds.has(r.line.poId)).map((r) => r.line.stockItemId)
  );
  if ([...stockOverrides.keys()].some((id) => !selectedStockIds.has(id)))
    throw new Error("Reviewed article mapping is outside selected PO lines");
  const sourceNumbers =
    request.sourcePoNumberMode === "preserve-original-identities"
      ? planHistoricalSourcePoNumbers({
          selected: d.pos.filter((po) => selectedPoIds.has(po.id)),
          existingProperties: d.pos.filter((po) => po.companyId === properties),
        })
      : new Map<number, string>();
  const phase2Parents = new Map(data.phase2Review.parentReview.map((r) => [r.poId, r]));
  const supplierPlan = prepareSupplierTransferPlan(baseline, request, priorSupplierIds);
  const supplierRows = new Map(supplierPlan.data.rows.map((r) => [r.sourceSupplierId, r]));
  const ctx: HistoricalOtwReviewContext = {
    data,
    d,
    erp,
    properties,
    postingDate: request.postingDate,
    matchedParentReview,
    priorContainerIds,
    confirmations,
    stockOverrides,
    preserveDistinctCodes,
    sourceNumbers,
    phase2Parents,
    supplierRows,
  };
  const rows = ids.map((containerId) => reviewHistoricalOtwContainer(ctx, containerId));
  holdHistoricalGroupConflicts(d, properties, rows, preserveDistinctCodes);
  const ready = rows.filter((r) => !r.heldReasons.length && r.cost && (r.capitalization || r.periodicEvidence));
  const total = ready
    .reduce((sum, r) => sum.plus(exactAmount(defined(r.cost, "ready row cost").landed)), exactAmount("0"))
    .toFixed(2);
  const fullGroup = request.fullGroup === true;
  const requiredContainers = data.analysis.historicalOtwGroupPreflight.rows
    .filter((r) => !r.historyOnly && !r.alreadyLinked)
    .map((r) => r.containerId);
  const outstandingIds = new Set(requiredContainers);
  const retainedPartnerSuppliers = reviewRetainedPartnerSuppliers({
    ownerCompanyId: erp,
    fullGroup,
    decisions: request.retainedPartnerSuppliers ?? [],
    companies: data.topology,
    candidates: supplierPlan.data.rows.flatMap((r) => {
      const s = d.supplierMasters.find((x) => x.id === r.sourceSupplierId),
        balance = data.analysis.supplierRows.find((x) => x.supplierId === r.sourceSupplierId),
        review = data.phase2Review.supplierReview.find((x) => x.sourceSupplierId === r.sourceSupplierId);
      if (!s || !balance || !review) return [];
      const retainedDecision = request.retainedPartnerSuppliers?.find((decision) => decision.sourceSupplierId === s.id);
      return [
        {
          sourceSupplierId: s.id,
          companyId: s.companyId,
          active: s.active,
          deleted: s.deleted,
          signedBalance: balance.total,
          balances: balance.balanceByPostingCompany,
          verifiedPartnerCompanyIds: [...review.partnerCompanyIds, ...review.partnerJournalCompanyIds],
          outstandingPoIds: retainedDecision
            ? unresolvedRetainedPartnerPoIds({
                sourceSupplierId: s.id,
                partnerCompanyId: retainedDecision.partnerCompanyId,
                asOf: data.asOf,
                outstandingContainerIds: outstandingIds,
                pos: d.pos,
                physical: d.physical,
                receipts: d.receipts,
              })
            : d.pos
                .filter((po) => po.supplierId === s.id && (outstandingIds.has(po.containerId) || po.status === "Open"))
                .map((po) => po.id),
          mappingAction: r.mapping.action,
          heldReasons: r.heldReasons,
        },
      ];
    }),
  });
  const retainedIds = new Set(retainedPartnerSuppliers.map((r) => r.sourceSupplierId));
  const requiredSuppliers = d.supplierMasters
    .filter(
      (s) =>
        s.companyId === erp && !s.deleted && !data.analysis.internalSupplierIds.includes(s.id) && !retainedIds.has(s.id)
    )
    .map((s) => s.id);
  let supplierIdsToTransfer: number[] = [];
  const groupHeldReasons: string[] = [];
  try {
    supplierIdsToTransfer = selectHistoricalGroupScope({
      fullGroup,
      selectedContainerIds: ids,
      requiredContainerIds: requiredContainers,
      selectedPoSupplierIds: ready.map((r) => defined(r.originalSupplierId, "ready row supplier id")),
      requiredSupplierIds: requiredSuppliers,
      readySupplierIds: supplierPlan.data.readySupplierIds,
    });
  } catch (error) {
    groupHeldReasons.push(error instanceof Error ? error.message : "Full group scope unresolved");
  }
  const heldSupplierIds = fullGroup
    ? requiredSuppliers.filter((id) => !supplierPlan.data.readySupplierIds.includes(id))
    : [];
  const groupBridgeProjection =
    groupHeldReasons.length || !supplierIdsToTransfer.length
      ? null
      : projectHistoricalGroupBridge(
          erp,
          supplierPlan.data.rows
            .filter((r) => supplierIdsToTransfer.includes(r.sourceSupplierId))
            .reduce((sum, r) => sum.plus(exactAmount(r.balance)), exactAmount("0"))
            .toFixed(2),
          ready.map((r) => ({
            containerId: r.containerId,
            destinationCompanyId: r.destinationCompanyId,
            landed: defined(r.cost, "ready row cost").landed,
          }))
        );
  const result = {
    version: preserveDistinctCodes ? "historical-otw-v10" : "historical-otw-v9",
    retainedPartnerSuppliers,
    groupBridgeProjection,
    fullGroup,
    groupHeldReasons,
    heldSupplierIds,
    stockIdentityMode: preserveDistinctCodes
      ? "original-business-codes-and-scoped-storage"
      : "original-codes-and-aliases",
    sourcePoNumberMode: request.sourcePoNumberMode ?? "exact",
    supplierIdsToTransfer,
    baselineDigest: baseline.digest,
    supplierPlanDigest: supplierPlan.digest,
    erpCompanyId: erp,
    propertiesCompanyId: properties,
    postingDate: request.postingDate,
    reason: request.reason.trim(),
    rows,
    readyContainerIds: ready.map((r) => r.containerId),
    landedTotal: total,
    markup: "0.00",
    postingAuthorized: false,
    requiresSupplierCentralization: true,
    clearingRemainderRequiresReview: true,
  };
  return { digest: auditDigest(result), data: result };
}
