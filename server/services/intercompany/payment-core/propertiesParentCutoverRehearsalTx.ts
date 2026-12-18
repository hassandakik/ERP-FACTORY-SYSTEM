import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { type DbTransaction } from "../../../db";
import { buildPropertiesCutoverWorkpaper } from "./propertiesCutoverWorkpaper";
import { auditDigest } from "./cutoverAuditCore";
import { cutoverWriterIsRehearsal, isProductionCutoverWriter } from "../propertiesTestCutoverAuthority";
import { assertHistoricalOtwControls } from "./historicalOtwPostChecks";
import { assertOriginalVoucherEvidence } from "./assertOriginalVoucherEvidence";
import { applyHistoricalOtwRehearsalTx } from "./applyHistoricalOtwRehearsalTx";
import { type HistoricalOtwRequest } from "./prepareHistoricalOtwPlan";
import {
  preparePropertiesParentCutoverPlan,
  type ParentCutoverRequest,
} from "../prepare-parent-cutover-plan/preparePropertiesParentCutoverPlan";
import type { CutoverBaseline } from "./supplierTransferPlan";
import type { CutoverActor } from "./applySupplierTransferRehearsalTx";
import { verifyOtwPoReferenceScope } from "./verifyOtwPoReferenceScope";
import { propertiesCutoverReportingPairs } from "@shared/schema";
import {
  cutoverReportingPairs,
  enrollCutoverPairs,
  provisionCutoverCreditPair,
  type ProvisionedPair,
} from "./propertiesParentCutoverPairs";
import {
  archiveUnconvertedPoHistory,
  archiveVoucherHistory,
  assertFinalParentTopology,
  captureCutoverControls,
  includeEnrollmentCompanies,
  lockCutoverStartState,
  protectedHistoricalVoucherIds,
  recordParentCutoverAuditEvent,
  switchParentTopology,
} from "./propertiesParentCutoverHistory";

export type RehearsalRequest = {
  parent: ParentCutoverRequest;
  otw: HistoricalOtwRequest;
  expectedParentDigest: string;
  expectedOtwDigest: string;
};
export type CutoverChecks = { verifyProductionPoReferences?: true };

type Plan = ReturnType<typeof preparePropertiesParentCutoverPlan>;
type OtwResult = Awaited<ReturnType<typeof applyHistoricalOtwRehearsalTx>>;

function verifiedRehearsalPlan(baseline: CutoverBaseline, input: RehearsalRequest) {
  const plan = preparePropertiesParentCutoverPlan(baseline, input.parent);
  if (plan.digest !== input.expectedParentDigest || plan.data.heldReasons.length || input.otw.fullGroup !== true)
    throw new Error("Parent plan is stale, held, or lacks full Phase 4 group scope");
  for (const retained of input.otw.retainedPartnerSuppliers ?? []) {
    if (
      !plan.data.topology.reviewedChildren.some(
        (c) =>
          c.companyId === retained.partnerCompanyId &&
          c.companyType === "supplier_partner" &&
          c.decision?.action === "keep"
      )
    )
      throw new Error("Retained supplier history requires an explicit matching separate partner keep decision");
  }
  return plan;
}

/** The Phase 4 implementation itself verifies complete supplier/OTW scope.
 * If any row is held or the accounting checks fail, nothing below runs. */
async function applyFullGroupOtwTx(
  tx: DbTransaction,
  baseline: CutoverBaseline,
  input: RehearsalRequest,
  ctx: { plan: Plan; actor: CutoverActor }
) {
  const otw = await applyHistoricalOtwRehearsalTx(tx, baseline, input.otw, input.expectedOtwDigest, ctx.actor);
  const required = ctx.plan.data.outstandingOtwContainerIds;
  const converted = otw.results.map((r) => r.containerId).sort((a, b) => a - b);
  if (auditDigest(required) !== auditDigest(converted)) throw new Error("Full group OTW conversion did not reconcile");
  return { otw, converted };
}

async function provisionCutoverCreditPairs(tx: DbTransaction, plan: Plan, baseline: CutoverBaseline) {
  const pairs: ProvisionedPair[] = [];
  const companies = { properties: baseline.data.propertiesCompanyId, former: baseline.data.erpCompanyId };
  for (const row of plan.data.pairRows) pairs.push(await provisionCutoverCreditPair(tx, row, companies));
  return pairs;
}

type ArchiveInput = {
  baseline: CutoverBaseline;
  input: RehearsalRequest;
  plan: Plan;
  otw: OtwResult;
  pairs: ProvisionedPair[];
  checks: CutoverChecks;
};

async function archiveOriginalHistoryTx(tx: DbTransaction, archive: ArchiveInput) {
  const { baseline, input, plan, otw, pairs, checks } = archive;
  const { data } = baseline;
  const { historicalPos, topology } = plan.data;
  const voucherIds = protectedHistoricalVoucherIds(data, historicalPos, otw, pairs);
  const archived = data.documents.voucherRows.filter((v) => voucherIds.has(v.id));
  if (archived.length !== voucherIds.size) throw new Error("Incomplete historical voucher ownership evidence");
  const convertedPoIds = new Set(otw.results.map((r) => r.destinationPoId));
  const unconvertedHistory = historicalPos.filter((row) => !convertedPoIds.has(row.poId));
  const archivedPoIds = await archiveUnconvertedPoHistory(
    tx,
    unconvertedHistory,
    plan.digest,
    Boolean(checks.verifyProductionPoReferences)
  );
  const poReferenceScope = checks.verifyProductionPoReferences
    ? verifyOtwPoReferenceScope({
        original: data.documents.pos,
        enrolledCompanyIds: topology.enrolledCompanyIds,
        retainedCompanyIds: (input.otw.retainedPartnerSuppliers ?? []).map((item) => item.partnerCompanyId),
        selectedContainerIds: input.otw.containerIds,
        convertedPoIds: otw.results.map((row) => row.destinationPoId),
        archivedPoIds,
      })
    : null;
  await archiveVoucherHistory(tx, archived, plan.digest);
  return { archived, convertedPoIds, unconvertedHistory, poReferenceScope };
}

async function enrollAndRegisterPairsTx(tx: DbTransaction, archive: ArchiveInput) {
  const { baseline, plan, otw, pairs } = archive;
  const properties = baseline.data.propertiesCompanyId;
  const stamp = { properties, cutoverDigest: plan.digest, effectiveDate: baseline.data.asOf };
  await switchParentTopology(tx, plan.data.topology);
  await includeEnrollmentCompanies(tx, properties, pairs);
  await enrollCutoverPairs(tx, pairs, stamp);
  const exactPairs = cutoverReportingPairs(pairs, otw.groupBridge, stamp);
  await assertTransactionCompanyScope(tx, properties);
  const registeredReportingPairs = await tx.insert(propertiesCutoverReportingPairs).values(exactPairs).returning();
  await assertFinalParentTopology(tx, plan.data.topology);
  return registeredReportingPairs;
}

function cutoverEventType(tx: DbTransaction, rehearsalOnly: boolean) {
  if (rehearsalOnly) return "properties-parent-cutover-rehearsal";
  return isProductionCutoverWriter(tx)
    ? "properties-parent-cutover-production-committed"
    : "properties-parent-cutover-test-committed";
}

/** One rollback-only transaction, with Phase 4 actually executed first.
 * A client cannot supply a boolean or a fabricated completion certificate.
 * Phase 6 must supply a release/backup gate before any real activation. */
export async function applyPropertiesParentCutoverRehearsalTx(
  tx: DbTransaction,
  baseline: CutoverBaseline,
  input: RehearsalRequest,
  actor: CutoverActor,
  checks: CutoverChecks = {}
) {
  const rehearsalOnly = cutoverWriterIsRehearsal(tx, actor);
  const plan = verifiedRehearsalPlan(baseline, input);
  const { data } = baseline,
    { topology } = plan.data;
  const properties = data.propertiesCompanyId,
    former = data.erpCompanyId;
  await lockCutoverStartState(tx, data, topology);
  const { otw, converted } = await applyFullGroupOtwTx(tx, baseline, input, { plan, actor });
  const allCompanyIds = data.topology.map((c) => c.id);
  const before = await captureCutoverControls(tx, allCompanyIds, data.asOf);
  const pairs = await provisionCutoverCreditPairs(tx, plan, baseline);
  const archive = { baseline, input, plan, otw, pairs, checks };
  const { archived, convertedPoIds, unconvertedHistory, poReferenceScope } = await archiveOriginalHistoryTx(
    tx,
    archive
  );
  const registeredReportingPairs = await enrollAndRegisterPairsTx(tx, archive);
  const after = await captureCutoverControls(tx, allCompanyIds, data.asOf);
  assertHistoricalOtwControls(before, after, []);
  const reportingWorkpaper = buildPropertiesCutoverWorkpaper(registeredReportingPairs, data.controls, after);
  await assertOriginalVoucherEvidence(tx, baseline, allCompanyIds);
  await recordParentCutoverAuditEvent(tx, {
    properties,
    former,
    eventType: cutoverEventType(tx, rehearsalOnly),
    actorUserId: actor.userId,
    payload: {
      planDigest: plan.digest,
      baselineDigest: baseline.digest,
      otwPlanDigest: otw.planDigest,
      topology: topology.changes,
      reportingPairs: registeredReportingPairs,
      reportingWorkpaper,
      pairs,
      archivedPoCount: unconvertedHistory.length,
      archivedVoucherCount: archived.length,
      openingBalancesEdited: false,
      rehearsalOnly,
    },
  });
  return {
    planDigest: plan.digest,
    otwPlanDigest: otw.planDigest,
    topology: topology.changes,
    pairs,
    registeredReportingPairs,
    reportingWorkpaper,
    otwSummary: otwSummary(data, otw, { converted, convertedPoIds }),
    archivedPoCount: unconvertedHistory.length,
    archivedVoucherCount: archived.length,
    convertedContainers: converted.length,
    poReferenceScope,
    originalBalancesUnchangedByParentSwitch: true,
    productionActivationAuthorized: false,
    rehearsalOnly,
  };
}

function otwSummary(
  data: CutoverBaseline["data"],
  otw: OtwResult,
  scope: { converted: number[]; convertedPoIds: Set<number> }
) {
  return {
    containerIds: scope.converted,
    landedTotal: otw.landedTotal,
    supplierIds: otw.supplierResults.results.map((r) => r.sourceSupplierId).sort((a, b) => a - b),
    signedTransferTotal: otw.supplierResults.signedTransferTotal,
    originalLineCount: data.documents.lines.filter((row) => scope.convertedPoIds.has(row.line.poId)).length,
    protectedHistory: otw.protectedHistory,
    containers: otw.results,
    suppliers: otw.supplierResults.results,
  };
}
