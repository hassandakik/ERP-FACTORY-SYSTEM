import { preparePropertiesTradingSetup } from "../payment-core/propertiesTradingSetupRehearsal";
import { auditDigest } from "../payment-core/cutoverAuditCore";
import type { CutoverBaseline } from "../payment-core/supplierTransferPlan";
import { planPropertiesParentTopology, type ParentChildDecision } from "./parentCutoverTopology";
import { defined } from "@shared/defined";

export type LegacyCreditReview = { companyId: number; formerParentReceivableAccountId: number; evidence: string };
export type ParentCutoverRequest = {
  baselineDigest: string;
  childDecisions: ParentChildDecision[];
  legacyCredits: LegacyCreditReview[];
};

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
  const reviews = new Map<number, LegacyCreditReview>();
  for (const r of request.legacyCredits) {
    if (
      !topology.enrolledCompanyIds.includes(r.companyId) ||
      r.companyId === former ||
      reviews.has(r.companyId) ||
      r.evidence.trim().length < 8 ||
      r.evidence.length > 2000
    )
      throw new Error("Invalid or repeated reviewed legacy credit mapping");
    reviews.set(r.companyId, { ...r, evidence: r.evidence.trim() });
  }
  const account = (id: number | null | undefined, owner: number, type: RegExp) =>
    d.ledgerMasters.find(
      (a) => a.id === id && a.companyId === owner && a.active && !a.deletedAt && type.test(a.accountType)
    );
  const balance = (companyId: number, kind: "ledger" | "supplier", id: number | null) =>
    id === null
      ? null
      : (data.controls.find((c) => c.companyId === companyId)?.ledger.find((l) => l.kind === kind && l.id === id)
          ?.historicalBaseClosing ?? null);
  const pairRows = topology.enrolledCompanyIds.map((companyId) => {
    const reasons: string[] = [];
    const company = defined(
      data.topology.find((c) => c.id === companyId),
      `enrolled company ${companyId}`
    );
    const source = defined(
      data.topology.find((c) => c.id === properties),
      "Properties company"
    );
    const matches = d.policies.filter(
      (p) =>
        p.sourceCompanyId === properties &&
        p.destinationCompanyId === companyId &&
        p.relationshipType === "container_trade" &&
        p.tradeEnabled &&
        p.baseCurrency === "USD"
    );
    const policy = matches.length === 1 ? matches[0] : null;
    const partner = policy
      ? d.supplierMasters.find(
          (s) => s.id === policy.destinationSupplierId && s.companyId === companyId && s.active && !s.deleted
        )
      : undefined;
    const normalized = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();
    if (!policy || !partner || normalized(partner.name) !== normalized(source.name))
      reasons.push("verified-properties-partner-policy-required");
    const targets = policy
      ? ([
          [policy.sourceReceivableAccountId, properties, /asset/i],
          [policy.sourcePurchaseAccountId, properties, /expense|cost/i],
          [policy.sourceSalesAccountId, properties, /income|sales|revenue/i],
          [policy.sourceCostAccountId, properties, /expense|cost/i],
          [policy.sourceChargeAccrualAccountId, properties, /liability/i],
          [policy.destinationPayableAccountId, companyId, /liability/i],
          [policy.destinationGitAccountId, companyId, /asset/i],
        ] as const)
      : [];
    if (
      !policy ||
      targets.some(([id, owner, type]) => !account(id, owner, type)) ||
      new Set(targets.map((t) => t[0])).size !== targets.length
    )
      reasons.push("verified-distinct-trading-ledgers-required");
    const settings = d.settings.filter((s) => s.companyId === companyId);
    if (settings.length > 1) reasons.push("ambiguous-company-settings");
    const oldCredit = settings[0]?.parentCreditAccountId ?? null;
    const oldParentId = company.parentCompanyId;
    const review = reviews.get(companyId);
    let oldReceivableId: number | null = null;
    if (oldParentId === former && oldCredit !== null) {
      if (!account(oldCredit, companyId, /liability|intercompany/i))
        reasons.push("invalid-original-child-credit-account");
      if (!review || !account(review.formerParentReceivableAccountId, former, /asset|intercompany/i))
        reasons.push("review-original-parent-receivable-account");
      else {
        oldReceivableId = review.formerParentReceivableAccountId;
        const original = data.phase2Review.creditReview.find((r) => r.companyId === companyId);
        if (
          !original ||
          original.heldReasons.length ||
          original.childCreditAccountId !== oldCredit ||
          original.originalParentReceivableAccountId !== oldReceivableId
        )
          reasons.push("original-credit-pair-evidence-mismatch");
        const links = d.links.filter(
          (l) =>
            l.active &&
            (l.sourceLedgerAccountId === oldCredit ||
              l.destLedgerAccountId === oldCredit ||
              l.sourceLedgerAccountId === oldReceivableId ||
              l.destLedgerAccountId === oldReceivableId)
        );
        const exactPair = (l: (typeof links)[number]) =>
          (l.sourceCompanyId === former &&
            l.sourceLedgerAccountId === oldReceivableId &&
            l.destCompanyId === companyId &&
            l.destLedgerAccountId === oldCredit) ||
          (l.destCompanyId === former &&
            l.destLedgerAccountId === oldReceivableId &&
            l.sourceCompanyId === companyId &&
            l.sourceLedgerAccountId === oldCredit);
        if (links.some((l) => !exactPair(l))) reasons.push("conflicting-original-credit-pair");
      }
    } else if (oldCredit !== null || review) reasons.push("unexpected-legacy-credit-account-review");
    if (
      oldParentId === former &&
      oldCredit === null &&
      d.pos.some(
        (p) =>
          p.companyId === companyId &&
          d.parentMarkers.some((m) => m.sourceId === companyId + ":" + p.poNumber + ":parent-intercompany")
      )
    )
      reasons.push("historical-parent-posting-without-configured-credit");
    // Create a separate zero-opening legacy credit pair. Do not alias the
    // linked resale supplier balance to a second ledger liability.
    const childCode = "PCUT-" + properties + "-PAY",
      parentCode = "PCUT-" + companyId + "-REC";
    if (
      d.ledgerMasters.some(
        (a) =>
          (a.companyId === companyId && a.code === childCode) || (a.companyId === properties && a.code === parentCode)
      )
    )
      reasons.push("reserved-new-credit-code-already-exists");
    for (const reason of reasons) heldReasons.push(companyId + ":" + reason);
    return {
      companyId,
      companyName: company.name,
      oldParentId,
      oldCreditAccountId: oldCredit,
      oldParentReceivableAccountId: oldReceivableId,
      oldCreditBalance: balance(companyId, "ledger", oldCredit),
      oldParentReceivableBalance: oldParentId === null ? null : balance(oldParentId, "ledger", oldReceivableId),
      legacyReview: review ?? null,
      relationshipId: policy?.id ?? null,
      relationshipVersion: policy?.version ?? null,
      resaleSupplierId: partner?.id ?? null,
      sourceReceivableAccountId: policy?.sourceReceivableAccountId ?? null,
      newCreditPair: { childCode, parentCode, openingBalance: "0.00", distinctFromResale: true },
      heldReasons: reasons.sort(),
    };
  });
  for (const field of ["oldParentReceivableAccountId", "sourceReceivableAccountId"] as const) {
    const ids = pairRows.map((row) => row[field]).filter((id): id is number => id !== null);
    if (new Set(ids).size !== ids.length) heldReasons.push("ambiguous-shared-pair-account:" + field);
  }
  const linkedPoIds = new Set(
    d.trades.flatMap((t) => [t.destinationPoId, t.originalSupplierPoId]).filter((id): id is number => id !== null)
  );
  const parentLinks = new Map(data.analysis.parentLinks.map((p) => [p.poId, p]));
  const historicalPos = d.pos
    .filter((p) => topology.enrolledCompanyIds.includes(p.companyId) && !linkedPoIds.has(p.id))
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
