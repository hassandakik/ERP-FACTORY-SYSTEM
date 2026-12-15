import { preparePropertiesTradingSetup } from "../payment-core/propertiesTradingSetupRehearsal";
import { auditDigest } from "../payment-core/cutoverAuditCore";
import type { CutoverBaseline } from "../payment-core/supplierTransferPlan";
import { planPropertiesParentTopology, type ParentChildDecision } from "./parentCutoverTopology";
import { parentCutoverPairRow, type LegacyCreditReview } from "./parentCutoverPairRows";

export type { LegacyCreditReview };
export type ParentCutoverRequest = {
  baselineDigest: string;
  childDecisions: ParentChildDecision[];
  legacyCredits: LegacyCreditReview[];
};

function reviewedLegacyCredits(request: ParentCutoverRequest, enrolledCompanyIds: number[], former: number) {
  const reviews = new Map<number, LegacyCreditReview>();
  for (const r of request.legacyCredits) {
    if (
      !enrolledCompanyIds.includes(r.companyId) ||
      r.companyId === former ||
      reviews.has(r.companyId) ||
      r.evidence.trim().length < 8 ||
      r.evidence.length > 2000
    )
      throw new Error("Invalid or repeated reviewed legacy credit mapping");
    reviews.set(r.companyId, { ...r, evidence: r.evidence.trim() });
  }
  return reviews;
}

function historicalPoRows(data: CutoverBaseline["data"], enrolledCompanyIds: number[]) {
  const d = data.documents;
  const linkedPoIds = new Set(
    d.trades.flatMap((t) => [t.destinationPoId, t.originalSupplierPoId]).filter((id): id is number => id !== null)
  );
  const parentLinks = new Map(data.analysis.parentLinks.map((p) => [p.poId, p]));
  const historicalPos = d.pos
    .filter((p) => enrolledCompanyIds.includes(p.companyId) && !linkedPoIds.has(p.id))
    .map((p) => {
      const old = parentLinks.get(p.id);
      return {
        poId: p.id,
        companyId: p.companyId,
        originalPoNumber: p.poNumber,
        containerId: p.containerId,
        originalPurchaseVoucherId: p.voucherId,
        originalParentCompanyId: old?.originalParentCompanyId ?? null,
        originalParentVoucherId: old?.parentVoucherId ?? null,
        status: old?.status === "recorded" ? "recorded" : "held-no-current-parent-lookup",
      };
    })
    .sort((a, b) => a.poId - b.poId);
  return historicalPos;
}

export function preparePropertiesParentCutoverPlan(baseline: CutoverBaseline, request: ParentCutoverRequest) {
  if (baseline.digest !== request.baselineDigest) throw new Error("Stale parent cutover baseline");
  const { data } = baseline,
    d = data.documents,
    properties = data.propertiesCompanyId,
    former = data.erpCompanyId;
  const topology = planPropertiesParentTopology({
    companies: data.topology,
    formerParentId: former,
    propertiesId: properties,
    globalParentValue: d.globalParentValue,
    authorizedCompanyIds: data.topology.map((c) => c.id),
    childDecisions: request.childDecisions,
  });
  const heldReasons = [...topology.heldReasons];
  const setup = preparePropertiesTradingSetup(baseline, topology.enrolledCompanyIds);
  // All active ERP children in the purchasing group must enroll; a keep
  // decision cannot leave an alternate ordinary external purchasing route.
  for (const child of topology.reviewedChildren)
    if (child.companyType === "erp" && child.active && child.decision?.action === "keep")
      heldReasons.push("active-erp-child-excluded:" + child.companyId);
  const reviews = reviewedLegacyCredits(request, topology.enrolledCompanyIds, former);
  const ctx = { data, properties, former, reviews };
  const pairRows = topology.enrolledCompanyIds.map((companyId) => parentCutoverPairRow(ctx, companyId, heldReasons));
  for (const field of ["oldParentReceivableAccountId", "sourceReceivableAccountId"] as const) {
    const ids = pairRows.map((row) => row[field]).filter((id): id is number => id !== null);
    if (new Set(ids).size !== ids.length) heldReasons.push("ambiguous-shared-pair-account:" + field);
  }
  const historicalPos = historicalPoRows(data, topology.enrolledCompanyIds);
  const requiredContainers = data.analysis.historicalOtwGroupPreflight.rows.filter(
    (r) => !r.historyOnly && !r.alreadyLinked
  );
  for (const row of requiredContainers)
    if (!topology.enrolledCompanyIds.includes(row.companyId))
      heldReasons.push("outstanding-otw-in-excluded-company:" + row.companyId);
  const result = {
    version: "properties-parent-cutover-v2",
    tradingSetup: setup,
    baselineDigest: baseline.digest,
    asOf: data.asOf,
    topology,
    pairRows,
    historicalPos,
    outstandingOtwContainerIds: requiredContainers.map((r) => r.containerId).sort((a, b) => a - b),
    heldReasons: [...new Set(heldReasons)].sort(),
    openingBalanceWrites: false,
    financialPostingAuthorized: false,
    // A valid preview is never a certificate that Phase 4 or Phase 6 passed.
    productionActivationAuthorized: false,
    requiresCompletedFullGroupRehearsal: true,
    requiresIndependentConsolidationVerification: true,
  };
  return { digest: auditDigest(result), data: result };
}
