import { eq, sql } from "drizzle-orm";
import {
  companies,
  companySettings,
  systemSettings,
  intercompanyRelationshipPolicies,
  intercompanyAuditEvents,
  propertiesPurchasingEnrollments,
  propertiesCutoverPoHistory,
  propertiesCutoverVoucherHistory,
  propertiesCutoverReportingPairs,
} from "@shared/schema";
import { type DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import { buildPropertiesCutoverWorkpaper } from "./propertiesCutoverWorkpaper";
import { auditDigest } from "./cutoverAuditCore";
import { cutoverWriterIsRehearsal, isProductionCutoverWriter } from "../propertiesTestCutoverAuthority";
import { collectCutoverCompanyControls } from "./collectCutoverCompanyControls";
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
import { defined } from "@shared/defined";
import { ensureExactCreditPair, newZeroOpeningCredit } from "./propertiesCutoverCreditPairs";

export type RehearsalRequest = {
  parent: ParentCutoverRequest;
  otw: HistoricalOtwRequest;
  expectedParentDigest: string;
  expectedOtwDigest: string;
};
export type CutoverChecks = { verifyProductionPoReferences?: true };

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
  const plan = preparePropertiesParentCutoverPlan(baseline, input.parent);
  if (plan.digest !== input.expectedParentDigest || plan.data.heldReasons.length || input.otw.fullGroup !== true)
    throw new Error("Parent plan is stale, held, or lacks full Phase 4 group scope");
  const { data } = baseline,
    { topology, pairRows, historicalPos } = plan.data;
  for (const retained of input.otw.retainedPartnerSuppliers ?? []) {
    if (
      !topology.reviewedChildren.some(
        (c) =>
          c.companyId === retained.partnerCompanyId &&
          c.companyType === "supplier_partner" &&
          c.decision?.action === "keep"
      )
    )
      throw new Error("Retained supplier history requires an explicit matching separate partner keep decision");
  }
  const properties = data.propertiesCompanyId,
    former = data.erpCompanyId;
  const existing = await tx.select().from(propertiesPurchasingEnrollments).for("update");
  if (existing.length) throw new Error("Existing Properties cutover enrollment requires separate recovery");
  const current = await tx
    .select({
      id: companies.id,
      name: companies.name,
      code: companies.code,
      parentCompanyId: companies.parentCompanyId,
      companyType: companies.companyType,
      active: companies.active,
      baseCurrency: companies.baseCurrency,
    })
    .from(companies)
    .orderBy(companies.id)
    .for("update");
  if (auditDigest(current) !== auditDigest(data.topology)) throw new Error("Company topology changed since baseline");
  const [global] = await tx
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, "parentCompanyId"))
    .for("update");
  if (global?.value !== topology.globalParentBefore) throw new Error("Original global parent changed");
  // The Phase 4 implementation itself verifies complete supplier/OTW scope.
  // If any row is held or the accounting checks fail, nothing below runs.
  const otw = await applyHistoricalOtwRehearsalTx(tx, baseline, input.otw, input.expectedOtwDigest, actor);
  const required = plan.data.outstandingOtwContainerIds;
  const converted = otw.results.map((r) => r.containerId).sort((a, b) => a - b);
  if (auditDigest(required) !== auditDigest(converted)) throw new Error("Full group OTW conversion did not reconcile");
  const allCompanyIds = data.topology.map((c) => c.id);
  const captureControls = async () => {
    const controls = [];
    for (const companyId of allCompanyIds) {
      await assertTransactionCompanyScope(tx, companyId);
      controls.push(await collectCutoverCompanyControls(tx, companyId, data.asOf));
    }
    return controls;
  };
  const before = await captureControls();
  // Account changes below are metadata/new zero-opening ledgers only.
  const pairs = [];
  for (const row of pairRows) {
    await assertTransactionCompanyScope(tx, row.companyId);
    const relationshipId = defined(row.relationshipId, "cutover pair relationship id");
    const [policy] = await tx
      .select()
      .from(intercompanyRelationshipPolicies)
      .where(eq(intercompanyRelationshipPolicies.id, relationshipId))
      .for("update");
    if (
      !policy ||
      !policy.tradeEnabled ||
      policy.version !== row.relationshipVersion ||
      policy.destinationCompanyId !== row.companyId ||
      policy.sourceCompanyId !== properties ||
      policy.destinationSupplierId !== row.resaleSupplierId ||
      policy.sourceReceivableAccountId !== row.sourceReceivableAccountId
    )
      throw new Error("Reviewed trading policy changed");
    const [settings] = await tx
      .select()
      .from(companySettings)
      .where(eq(companySettings.companyId, row.companyId))
      .for("update");
    if ((settings?.parentCreditAccountId ?? null) !== row.oldCreditAccountId)
      throw new Error("Original child credit setting changed");
    const childCreditId = await newZeroOpeningCredit(
      tx,
      row.companyId,
      row.newCreditPair.childCode,
      "Properties Credit — separate parent account",
      "Liability"
    );
    const parentReceivableId = await newZeroOpeningCredit(
      tx,
      properties,
      row.newCreditPair.parentCode,
      row.companyName + " — Properties parent account",
      "Asset"
    );
    let legacyLinkId: number | null = null;
    if (row.oldCreditAccountId !== null && row.oldParentReceivableAccountId !== null) {
      legacyLinkId = await ensureExactCreditPair(
        tx,
        former,
        row.oldParentReceivableAccountId,
        row.companyId,
        row.oldCreditAccountId,
        "Properties cutover: archived original parent credit"
      );
    }
    const newLinkId = await ensureExactCreditPair(
      tx,
      properties,
      parentReceivableId,
      row.companyId,
      childCreditId,
      "Properties cutover: separate new parent credit"
    );
    await assertTransactionCompanyScope(tx, row.companyId);
    await tx
      .insert(companySettings)
      .values({ companyId: row.companyId, parentCreditAccountId: childCreditId })
      .onConflictDoUpdate({
        target: companySettings.companyId,
        set: { parentCreditAccountId: childCreditId, updatedAt: new Date() },
      });
    pairs.push({ ...row, relationshipId, childCreditId, parentReceivableId, legacyLinkId, newLinkId });
  }
  // Freeze ORIGINAL PO identities and original supplier-tagged voucher history,
  // not the newly created resale vouchers. Unknown parent provenance is held.
  const voucherIds = new Set<number>();
  for (const row of historicalPos) {
    if (row.originalPurchaseVoucherId !== null) voucherIds.add(row.originalPurchaseVoucherId);
    if (row.originalParentVoucherId !== null) voucherIds.add(row.originalParentVoucherId);
  }
  const oldSupplierIds = new Set(otw.supplierResults.results.map((r) => r.sourceSupplierId));
  for (const line of data.documents.entries)
    if (line.supplierId !== null && oldSupplierIds.has(line.supplierId)) voucherIds.add(line.voucherId);
  // Original subsidiary corrections and legacy parent journals are still
  // protected even when a marker is absent (their supplier/credit rows are
  // captured in the baseline). Include journals touching a reviewed old pair.
  const oldAccounts = new Set(
    pairs.flatMap((p) =>
      [p.oldCreditAccountId, p.oldParentReceivableAccountId].filter((id): id is number => id !== null)
    )
  );
  for (const line of data.documents.entries)
    if (line.ledgerAccountId !== null && oldAccounts.has(line.ledgerAccountId)) voucherIds.add(line.voucherId);
  const archived = data.documents.voucherRows.filter((v) => voucherIds.has(v.id));
  if (archived.length !== voucherIds.size) throw new Error("Incomplete historical voucher ownership evidence");
  const convertedPoIds = new Set(otw.results.map((r) => r.destinationPoId));
  const unconvertedHistory = historicalPos.filter((row) => !convertedPoIds.has(row.poId));
  const archivedPoIds: number[] = [];
  for (let start = 0; start < unconvertedHistory.length; start += 1000) {
    const insert = tx.insert(propertiesCutoverPoHistory).values(
      unconvertedHistory.slice(start, start + 1000).map((row) => ({
        poId: row.poId,
        companyId: row.companyId,
        originalPoNumber: row.originalPoNumber,
        originalPurchaseVoucherId: row.originalPurchaseVoucherId,
        originalParentCompanyId: row.originalParentCompanyId,
        originalParentVoucherId: row.originalParentVoucherId,
        status: row.status,
        cutoverDigest: plan.digest,
      }))
    );
    if (checks.verifyProductionPoReferences) {
      const inserted = await insert.returning({ poId: propertiesCutoverPoHistory.poId });
      archivedPoIds.push(...inserted.map((row) => row.poId));
    } else {
      await insert;
    }
  }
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
  for (let start = 0; start < archived.length; start += 1000) {
    await tx
      .insert(propertiesCutoverVoucherHistory)
      .values(
        archived
          .slice(start, start + 1000)
          .map((v) => ({ voucherId: v.id, companyId: v.companyId, cutoverDigest: plan.digest }))
      );
  }
  // Explicitly detach Properties FIRST if it used to be a child.
  for (const change of topology.changes) {
    await tx.update(companies).set({ parentCompanyId: change.newParentId }).where(eq(companies.id, change.companyId));
  }
  await tx
    .update(systemSettings)
    .set({ value: topology.globalParentAfter, updatedAt: new Date() })
    .where(eq(systemSettings.key, "parentCompanyId"));
  // The trusted database scope omits its primary company from the secondary
  // list. Once we switch current_company_id to an ERP child, enrollment
  // triggers must still see both verified account owners. Include the original
  // primary for this transaction only; never enable maintenance or add an
  // unapproved company. FORCE RLS and the enrollment triggers stay enabled.
  const scope = getDatabaseScopeRuntimeContext();
  if (scope?.kind === "tenant") {
    const allowed = [...new Set([scope.companyId, ...scope.authorizedCompanyIds])].sort((a, b) => a - b);
    if (
      scope.scopeMode !== "authorized-companies" ||
      scope.companyId !== properties ||
      pairs.some((pair) => !allowed.includes(pair.companyId))
    )
      throw new Error("Parent enrollment requires the verified Properties and ERP company scope");
    await tx.execute(sql`SELECT set_config('app.authorized_company_ids', ${allowed.join(",")}, true)`);
  }
  for (const pair of pairs) {
    await assertTransactionCompanyScope(tx, pair.companyId);
    await tx.insert(propertiesPurchasingEnrollments).values({
      erpCompanyId: pair.companyId,
      propertiesCompanyId: properties,
      formerParentCompanyId: pair.oldParentId,
      relationshipId: pair.relationshipId,
      formerChildCreditAccountId: pair.oldCreditAccountId,
      formerParentReceivableAccountId: pair.oldParentReceivableAccountId,
      newChildCreditAccountId: pair.childCreditId,
      newParentReceivableAccountId: pair.parentReceivableId,
      cutoverDigest: plan.digest,
      effectiveDate: data.asOf,
    });
  }
  const exactPairs: (typeof propertiesCutoverReportingPairs.$inferInsert)[] = [];
  for (const pair of pairs) {
    const base = {
      erpCompanyId: pair.companyId,
      rightCompanyId: pair.companyId,
      cutoverDigest: plan.digest,
      effectiveDate: data.asOf,
    };
    exactPairs.push({
      ...base,
      pairKind: "new-credit",
      leftCompanyId: properties,
      leftLedgerAccountId: pair.parentReceivableId,
      rightLedgerAccountId: pair.childCreditId,
    });
    if (pair.oldParentId !== null && pair.oldCreditAccountId !== null && pair.oldParentReceivableAccountId !== null)
      exactPairs.push({
        ...base,
        pairKind: "legacy-credit",
        leftCompanyId: pair.oldParentId,
        leftLedgerAccountId: pair.oldParentReceivableAccountId,
        rightLedgerAccountId: pair.oldCreditAccountId,
      });
    if (!pair.sourceReceivableAccountId || !pair.resaleSupplierId)
      throw new Error("Verified resale reporting pair missing");
    exactPairs.push({
      ...base,
      pairKind: "resale",
      leftCompanyId: properties,
      leftLedgerAccountId: pair.sourceReceivableAccountId,
      rightSupplierId: pair.resaleSupplierId,
    });
    const bridge = otw.groupBridge.find((b) => b.companyId === pair.companyId);
    if (bridge)
      exactPairs.push({
        ...base,
        pairKind: "migration-clearing",
        leftCompanyId: properties,
        leftLedgerAccountId: bridge.propertiesClearingAccountId,
        rightLedgerAccountId: bridge.erpClearingAccountId,
      });
  }
  await assertTransactionCompanyScope(tx, properties);
  const registeredReportingPairs = await tx.insert(propertiesCutoverReportingPairs).values(exactPairs).returning();
  const finalTopology = await tx
    .select({
      id: companies.id,
      name: companies.name,
      parentCompanyId: companies.parentCompanyId,
      companyType: companies.companyType,
      active: companies.active,
      baseCurrency: companies.baseCurrency,
    })
    .from(companies)
    .orderBy(companies.id);
  const intended = topology.topologyAfter.map(({ id, name, parentCompanyId, companyType, active, baseCurrency }) => ({
    id,
    name,
    parentCompanyId,
    companyType,
    active,
    baseCurrency,
  }));
  if (auditDigest(finalTopology) !== auditDigest(intended)) throw new Error("Parent topology did not reconcile");
  const [globalAfter] = await tx.select().from(systemSettings).where(eq(systemSettings.key, "parentCompanyId"));
  if (globalAfter?.value !== topology.globalParentAfter) throw new Error("Global parent did not reconcile");
  const after = await captureControls();
  assertHistoricalOtwControls(before, after, []);
  const reportingWorkpaper = buildPropertiesCutoverWorkpaper(registeredReportingPairs, data.controls, after);
  await assertOriginalVoucherEvidence(tx, baseline, allCompanyIds);
  await assertTransactionCompanyScope(tx, properties);
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: "properties-parent-cutover:v1:" + former,
    eventType: rehearsalOnly
      ? "properties-parent-cutover-rehearsal"
      : isProductionCutoverWriter(tx)
        ? "properties-parent-cutover-production-committed"
        : "properties-parent-cutover-test-committed",
    sourceCompanyId: properties,
    actorUserId: actor.userId,
    sourceReference: String(former),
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
    otwSummary: {
      containerIds: converted,
      landedTotal: otw.landedTotal,
      supplierIds: otw.supplierResults.results.map((r) => r.sourceSupplierId).sort((a, b) => a - b),
      signedTransferTotal: otw.supplierResults.signedTransferTotal,
      originalLineCount: data.documents.lines.filter((row) => convertedPoIds.has(row.line.poId)).length,
      protectedHistory: otw.protectedHistory,
      containers: otw.results,
      suppliers: otw.supplierResults.results,
    },
    archivedPoCount: unconvertedHistory.length,
    archivedVoucherCount: archived.length,
    convertedContainers: converted.length,
    poReferenceScope,
    originalBalancesUnchangedByParentSwitch: true,
    productionActivationAuthorized: false,
    rehearsalOnly,
  };
}
