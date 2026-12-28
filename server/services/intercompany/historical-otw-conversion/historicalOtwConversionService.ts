import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { TradingImportError } from "../container-trading-workbook/containerTradingWorkbook";
import { buildPropertiesOtwScopedReview } from "./buildPropertiesOtwScopedReview";
import {
  loadPropertiesCutoverBaselineTx,
  withPropertiesCutoverAuditScope,
  freezePropertiesPhase2ReviewFromBaseline,
  type AuditInput,
} from "../capture-cutover-baseline/capturePropertiesCutoverBaseline";
import {
  preparePropertiesParentCutoverPlan,
  type ParentCutoverRequest,
} from "../prepare-parent-cutover-plan/preparePropertiesParentCutoverPlan";
import { prepareSupplierTransferPlan, type CutoverBaseline } from "../payment-core/supplierTransferPlan";
import { exactAmount } from "../payment-core/cutoverAuditCore";
import { prepareHistoricalOtwPlan, type HistoricalOtwRequest } from "../payment-core/prepareHistoricalOtwPlan";
import { previouslyTransferredSupplierIds } from "../payment-core/supplierHistoryEvidence";
import {
  applyHistoricalOtwRehearsalTx,
  previouslyConvertedContainerIds,
} from "../payment-core/applyHistoricalOtwRehearsalTx";
import { lockCompany } from "../../../lib/companyLocks";

type Request = AuditInput & HistoricalOtwRequest;
export async function previewHistoricalOtwConversion(input: Request) {
  return withPropertiesCutoverAuditScope(input, (ids) =>
    db.transaction(
      async (tx) => {
        const baseline = await loadPropertiesCutoverBaselineTx(tx, input, ids);
        if (baseline.digest !== input.baselineDigest)
          throw new TradingImportError(409, "Accounting evidence changed; capture a new baseline");
        const prior = await previouslyTransferredSupplierIds(
          tx,
          baseline.data.documents.supplierMasters.filter((s) => s.companyId === input.erpCompanyId).map((s) => s.id)
        );
        const priorContainers = await previouslyConvertedContainerIds(tx, input.containerIds);
        try {
          return prepareHistoricalOtwPlan(baseline, input, prior, priorContainers);
        } catch (error) {
          throw new TradingImportError(400, error instanceof Error ? error.message : "Invalid historical OTW preview");
        }
      },
      { isolationLevel: "repeatable read", accessMode: "read only" }
    )
  );
}

/** Combined supplier/OTW conversion rehearsal always rolls back; no write route. */
export async function rehearseHistoricalOtwConversion(
  input: Request & { username: string; expectedPlanDigest: string }
) {
  if (process.env.NODE_ENV !== "test")
    throw new Error("Historical PO rehearsal is restricted to disposable test databases");
  class Rollback extends Error {
    constructor(readonly result: Awaited<ReturnType<typeof applyHistoricalOtwRehearsalTx>>) {
      super("Rollback historical PO rehearsal");
    }
  }
  return withPropertiesCutoverAuditScope(input, async (ids) => {
    try {
      await db.transaction(
        async (tx) => {
          // Same supplier cutover lock plus the normal linked trading source lock.
          await tx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtext(${"properties-supplier-centralization:" + input.erpCompanyId}))`
          );
          await lockCompany(tx, "linkedTrade", input.propertiesCompanyId);
          const baseline = await loadPropertiesCutoverBaselineTx(tx, input, ids);
          if (baseline.digest !== input.baselineDigest)
            throw new TradingImportError(409, "Accounting evidence changed");
          const result = await applyHistoricalOtwRehearsalTx(tx, baseline, input, input.expectedPlanDigest, input);
          throw new Rollback(result);
        },
        { isolationLevel: "serializable" }
      );
      throw new Error("Historical PO rehearsal did not roll back");
    } catch (error) {
      if (error instanceof Rollback) return { ...error.result, rolledBack: true };
      throw error;
    }
  });
}

/** The digest always covers the complete captured accounting evidence; the
 * compact response changes transport/display only, never verification scope. */
export function compactPropertiesCutoverBaseline(baseline: CutoverBaseline) {
  const { data } = baseline,
    d = data.documents;
  const physical = new Map(d.physical.map((c) => [c.id, c]));
  const required = data.analysis.historicalOtwGroupPreflight.rows.filter((r) => !r.historyOnly && !r.alreadyLinked);
  const containers = required.map((r) => ({
    containerId: r.containerId,
    companyId: r.companyId,
    containerNumber: r.containerNumber,
    cost: physical.get(r.containerId)?.grandTotal ?? null,
    mixedOrMultiplePos: r.mixedOrMultiplePos,
    poIds: r.pos.map((p) => p.poId),
  }));
  const completeCost = containers.every((c) => c.cost !== null);
  const source = data.topology.find((c) => c.id === data.erpCompanyId);
  return {
    digest: baseline.digest,
    scopedReview: buildPropertiesOtwScopedReview(data),
    data: {
      propertiesCompanyId: data.propertiesCompanyId,
      erpCompanyId: data.erpCompanyId,
      asOf: data.asOf,
      globalParentValue: d.globalParentValue,
      topology: data.topology,
      phase2Review: data.phase2Review,
      containers,
      internalSupplierIds: data.analysis.internalSupplierIds,
      creditSettings: d.settings.map((s) => ({
        companyId: s.companyId,
        parentCreditAccountId: s.parentCreditAccountId,
      })),
      creditBalances: data.phase2Review.creditReview.map((r) => ({
        companyId: r.companyId,
        childBalance:
          data.controls
            .find((c) => c.companyId === r.companyId)
            ?.ledger.find((l) => l.kind === "ledger" && l.id === r.childCreditAccountId)?.historicalBaseClosing ?? null,
        parentBalance:
          data.controls
            .find((c) => c.companyId === data.erpCompanyId)
            ?.ledger.find((l) => l.kind === "ledger" && l.id === r.originalParentReceivableAccountId)
            ?.historicalBaseClosing ?? null,
      })),
      summary: {
        isFormerParent: source?.parentCompanyId === null && String(data.erpCompanyId) === d.globalParentValue,
        containers: containers.length,
        landedTotal: completeCost
          ? containers.reduce((sum, c) => sum.plus(exactAmount(c.cost ?? "0")), exactAmount("0")).toFixed(2)
          : null,
        suppliers: data.phase2Review.supplierReview.length,
        historicalPos: d.pos.length,
        issueCount: data.analysis.issues.length,
        closedCompanyIds: data.analysis.closedCompanyIds,
      },
      postingAuthorized: false as const,
    },
  };
}

const parentProvisioningOnly =
  /^\d+:(verified-properties-partner-policy-required|verified-distinct-trading-ledgers-required)$/;

/** The compact workflow performs the same individual review, supplier, OTW
 * and parent validators against ONE read-only repeatable-read baseline.
 * Client approval is explicit; no generated journal/ledger or posting occurs. */
type QuickReviewInput = AuditInput & {
  otw: HistoricalOtwRequest;
  parent: ParentCutoverRequest;
  reviewEvidence: string;
};
/** Plan builders the compact review runs; injectable so tests can isolate the conflict classification. */
export const quickCutoverPlanners = {
  freezePropertiesPhase2ReviewFromBaseline,
  prepareSupplierTransferPlan,
  prepareHistoricalOtwPlan,
  preparePropertiesParentCutoverPlan,
};
export function prepareQuickPropertiesCutoverPlans(
  baseline: CutoverBaseline,
  input: QuickReviewInput,
  prior: readonly number[],
  converted: readonly number[],
  planners: typeof quickCutoverPlanners = quickCutoverPlanners
) {
  if (input.otw.fullGroup !== true)
    throw new TradingImportError(
      400,
      "Compact cutover verification requires the complete OTW group.",
      "PROPERTIES_CUTOVER_FULL_GROUP_REQUIRED"
    );
  if (input.otw.baselineDigest !== baseline.digest || input.parent.baselineDigest !== baseline.digest)
    throw new TradingImportError(
      409,
      "Accounting evidence changed. Capture a fresh baseline and review again.",
      "PROPERTIES_CUTOVER_BASELINE_STALE"
    );
  const evidence = input.reviewEvidence.trim();
  if (evidence.length < 8 || evidence.length > 1000)
    throw new TradingImportError(400, "Document and approve the complete review first");
  const review = baseline.data.phase2Review;
  const frozen = planners.freezePropertiesPhase2ReviewFromBaseline(baseline, {
    ...input,
    baselineDigest: baseline.digest,
    mappings: input.otw.mappings,
    parentReviews: review.parentReview.map((p) => ({
      poId: p.poId,
      action: p.status === "held" ? "hold" : "retain-proof",
      voucherId: p.status === "held" ? null : p.parentVoucherId,
      receivableAccountId: p.status === "held" ? null : p.parentReceivableAccountId,
      evidence: p.status === "held" ? p.heldReasons.join("; ") : evidence + " | Baseline " + baseline.digest,
    })),
    creditReviews: review.creditReview.map((p) => ({
      companyId: p.companyId,
      action: p.heldReasons.length ? "hold" : "retain-pair",
      receivableAccountId: p.heldReasons.length ? null : p.originalParentReceivableAccountId,
      evidence: p.heldReasons.length ? p.heldReasons.join("; ") : evidence + " | Baseline " + baseline.digest,
    })),
  });
  try {
    const supplier = planners.prepareSupplierTransferPlan(baseline, input.otw, prior);
    const otw = planners.prepareHistoricalOtwPlan(baseline, input.otw, prior, converted);
    const parent = planners.preparePropertiesParentCutoverPlan(baseline, input.parent);
    if (supplier.digest !== otw.data.supplierPlanDigest) throw new Error("Supplier preview identity changed");
    const idsMatch =
      input.otw.containerIds
        .slice()
        .sort((a, b) => a - b)
        .join(",") ===
      parent.data.outstandingOtwContainerIds
        .slice()
        .sort((a, b) => a - b)
        .join(",");
    const groupHolds = [
      ...otw.data.groupHeldReasons,
      ...(idsMatch ? [] : ["Selected OTW scope differs from parent review"]),
    ];
    const heldContainers = otw.data.rows.flatMap((row) => {
      const reasons = row.heldReasons.filter((r) => r !== "trading-account-mapping-unavailable");
      return reasons.length ? [{ containerId: row.containerId, containerNumber: row.containerNumber, reasons }] : [];
    });
    const parentHolds = [
      ...parent.data.heldReasons.filter((r) => !parentProvisioningOnly.test(r)),
      ...parent.data.tradingSetup.data.heldReasons,
    ];
    const retained = otw.data.retainedPartnerSuppliers;
    return {
      baselineDigest: baseline.digest,
      frozenDigest: frozen.digest,
      supplierPlanDigest: supplier.digest,
      otwDigest: otw.digest,
      parentDigest: parent.digest,
      provisioningDigest: parent.data.tradingSetup.digest,
      containerIds: parent.data.outstandingOtwContainerIds,
      heldContainers,
      groupHolds,
      parentHolds,
      heldSupplierIds: otw.data.heldSupplierIds,
      retainedPartnerSuppliers: retained,
      supplierCount: otw.data.supplierIdsToTransfer.length,
      signedSupplierTotal: supplier.data.signedTransferTotal,
      plannedSetup: parent.data.tradingSetup.data.counts,
      pairRows: parent.data.pairRows.map((r) => ({
        companyId: r.companyId,
        companyName: r.companyName,
        oldCreditAccountId: r.oldCreditAccountId,
        oldParentReceivableAccountId: r.oldParentReceivableAccountId,
        oldCreditBalance: r.oldCreditBalance,
        oldParentReceivableBalance: r.oldParentReceivableBalance,
      })),
      postingAuthorized: false as const,
      productionActivationAuthorized: false as const,
    };
  } catch (error) {
    throw new TradingImportError(400, error instanceof Error ? error.message : "Invalid compact cutover review");
  }
}

/** Collaborators of the compact preview; injectable so tests need no module mocks. */
export const quickCutoverPreviewDeps = {
  withPropertiesCutoverAuditScope,
  transaction: ((run, config) => db.transaction(run, config)) as typeof db.transaction,
  loadPropertiesCutoverBaselineTx,
  previouslyTransferredSupplierIds,
  previouslyConvertedContainerIds,
  planners: quickCutoverPlanners,
};
export async function previewQuickPropertiesCutover(
  input: QuickReviewInput,
  deps: typeof quickCutoverPreviewDeps = quickCutoverPreviewDeps
) {
  return deps.withPropertiesCutoverAuditScope(input, (ids) =>
    deps.transaction(
      async (tx) => {
        const baseline = await deps.loadPropertiesCutoverBaselineTx(tx, input, ids);
        const prior = await deps.previouslyTransferredSupplierIds(
          tx,
          baseline.data.documents.supplierMasters.filter((s) => s.companyId === input.erpCompanyId).map((s) => s.id)
        );
        const converted = await deps.previouslyConvertedContainerIds(tx, input.otw.containerIds);
        return prepareQuickPropertiesCutoverPlans(baseline, input, prior, converted, deps.planners);
      },
      { isolationLevel: "repeatable read", accessMode: "read only" }
    )
  );
}
