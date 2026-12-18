import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { capturePropertiesConsolidationTx, runPinnedPropertiesRehearsal } from "./propertiesCutoverPinnedReports";
import { assertPropertiesCutoverConsolidation } from "./propertiesCutoverConsolidation";
import { TradingImportError } from "../container-trading-workbook/containerTradingWorkbook";
import { auditDigest, exactAmount } from "./cutoverAuditCore";
import { cutoverWriterIsRehearsal, isProductionCutoverWriter } from "../propertiesTestCutoverAuthority";
import { assertHistoricalOtwControls } from "./historicalOtwPostChecks";
import { prepareHistoricalOtwPlan, type HistoricalOtwRequest } from "./prepareHistoricalOtwPlan";
import { applyPropertiesTradingSetupRehearsalTx } from "./propertiesTradingSetupRehearsal";
import {
  loadPropertiesCutoverBaselineTx,
  withPropertiesCutoverAuditScope,
  type AuditInput,
} from "../capture-cutover-baseline/capturePropertiesCutoverBaseline";
import {
  preparePropertiesParentCutoverPlan,
  type ParentCutoverRequest,
} from "../prepare-parent-cutover-plan/preparePropertiesParentCutoverPlan";
import {
  type RehearsalRequest,
  type CutoverChecks,
  applyPropertiesParentCutoverRehearsalTx,
} from "./propertiesParentCutoverRehearsalTx";

export { applyPropertiesParentCutoverRehearsalTx };

/** Never called by an HTTP mutation route. Always rolls back, even on success. */
export async function rehearsePropertiesParentCutover(input: AuditInput & RehearsalRequest & { username: string }) {
  if (process.env.NODE_ENV !== "test" || !hasRolePermission(input.role, "system.developer"))
    throw new Error("Parent cutover rehearsal requires disposable Developer environment");
  class Rollback extends Error {
    constructor(readonly result: Awaited<ReturnType<typeof applyPropertiesParentCutoverRehearsalTx>>) {
      super("Rollback Properties parent rehearsal");
    }
  }
  return withPropertiesCutoverAuditScope(input, async (ids) => {
    try {
      await db.transaction(
        async (tx) => {
          await tx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtext(${"properties-supplier-centralization:" + input.erpCompanyId}))`
          );
          await tx.execute(sql`SELECT pg_advisory_xact_lock(741235,${input.propertiesCompanyId})`);
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('properties-parent-cutover'))`);
          const baseline = await loadPropertiesCutoverBaselineTx(tx, input, ids);
          const result = await applyPropertiesParentCutoverRehearsalTx(tx, baseline, input, input);
          await tx.execute(sql.raw("SET CONSTRAINTS ALL IMMEDIATE"));
          throw new Rollback(result);
        },
        { isolationLevel: "serializable" }
      );
      throw new Error("Parent cutover rehearsal did not roll back");
    } catch (error) {
      if (error instanceof Rollback) return { ...error.result, rolledBack: true };
      throw error;
    }
  });
}

/** First-time setup and complete cutover in ONE serializable disposable
 * transaction. The reviewed setup has no generated IDs yet; rederive the
 * parent and OTW plans only after actual account IDs exist. This is rehearsal,
 * not authority to use generated IDs or a new plan digest in production.
 */
export type ProvisionedCutoverInput = AuditInput & {
  parent: ParentCutoverRequest;
  otw: HistoricalOtwRequest;
  expectedOriginalParentDigest: string;
  expectedProvisioningDigest: string;
  provisioningEvidence: string;
  username: string;
  expectedOriginalOtwDigest?: string;
  expectedContainerCount?: number;
  expectedLandedTotal?: string;
};

/** Shared full transaction. Writers independently require either a rehearsal
 * or the capability bound to an explicitly authorized isolated test transaction.
 */
export async function applyPropertiesCutoverWithProvisioningTx(
  tx: DbTransaction,
  input: ProvisionedCutoverInput,
  ids: number[],
  checks: CutoverChecks = {}
) {
  cutoverWriterIsRehearsal(tx, input);
  const strictReportScope = getStrictReportScope(tx, checks);
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${"properties-supplier-centralization:" + input.erpCompanyId}))`
  );
  await tx.execute(sql`SELECT pg_advisory_xact_lock(741235,${input.propertiesCompanyId})`);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('properties-parent-cutover'))`);
  const original = await loadPropertiesCutoverBaselineTx(tx, input, ids);
  const matchesOriginalDigestInputParent = () => original.digest !== input.parent.baselineDigest ||
    original.digest !== input.otw.baselineDigest ||
    input.otw.fullGroup !== true;
  if (matchesOriginalDigestInputParent())
    throw new TradingImportError(
      409,
      "Accounting evidence changed. Capture a fresh baseline and review again.",
      "PROPERTIES_CUTOVER_BASELINE_STALE"
    );
  const parentBefore = preparePropertiesParentCutoverPlan(original, input.parent);
  if (
    parentBefore.digest !== input.expectedOriginalParentDigest ||
    parentBefore.data.tradingSetup.digest !== input.expectedProvisioningDigest ||
    parentBefore.data.heldReasons.some(
      (reason) =>
        !/^\d+:(verified-properties-partner-policy-required|verified-distinct-trading-ledgers-required)$/.test(reason)
    )
  )
    throw new Error("Parent review has unresolved non-provisioning holds or changed evidence");
  if (input.expectedOriginalOtwDigest !== undefined) {
    const originalOtw = prepareHistoricalOtwPlan(original, input.otw);
    if (originalOtw.digest !== input.expectedOriginalOtwDigest)
      throw new Error("The reviewed OTW plan changed; capture and review it again");
    const selected = [...input.otw.containerIds].sort((a, b) => a - b);
    if (auditDigest(selected) !== auditDigest(parentBefore.data.outstandingOtwContainerIds))
      throw new Error("Only the complete reviewed unreceived OTW scope may be transferred");
    const total = selected
      .reduce((sum, id) => {
        const container = original.data.documents.physical.find((row) => row.id === id);
        if (!container || container.status !== "OTW" || container.deleted || container.offloadDate)
          throw new Error("Selected container is not unreceived OTW: " + id);
        return sum.plus(exactAmount(container.grandTotal ?? "0"));
      }, exactAmount("0"))
      .toFixed(2);
    validateContainerCount(selected, input, total);
  }
  const reportCompanyIds = [input.propertiesCompanyId, ...parentBefore.data.topology.enrolledCompanyIds].sort(
    (a, b) => a - b
  );
  const reportBefore = await capturePropertiesConsolidationTx(
    tx,
    input.propertiesCompanyId,
    reportCompanyIds,
    input.asOf,
    strictReportScope
  );
  const setup = await applyPropertiesTradingSetupRehearsalTx(
    tx,
    original,
    parentBefore.data.topology.enrolledCompanyIds,
    input.expectedProvisioningDigest,
    input.provisioningEvidence,
    input
  );
  await assertTransactionCompanyScope(tx, input.propertiesCompanyId);
  const provisioned = await loadPropertiesCutoverBaselineTx(tx, input, ids);
  const addedSuppliers = new Set(setup.relationships.map((p) => p.partnerSupplierId)),
    addedAccounts = new Set(setup.accountIds),
    addedPolicies = new Set(setup.relationships.map((p) => p.relationshipId));
  const d = provisioned.data.documents;
  const oldDocuments = {
    ...d,
    supplierMasters: d.supplierMasters.filter((s) => !addedSuppliers.has(s.id)),
    ledgerMasters: d.ledgerMasters.filter((a) => !addedAccounts.has(a.id)),
    policies: d.policies.filter((p) => !addedPolicies.has(p.id)),
    creditAccountIds: d.creditAccountIds.filter((id) => !addedAccounts.has(id)),
  };
  const hasTradingProvisioningChangedOriginal = () => auditDigest(original.data.documents) !== auditDigest(oldDocuments) ||
    auditDigest(original.data.topology) !== auditDigest(provisioned.data.topology) ||
    auditDigest(original.data.stockMovements) !== auditDigest(provisioned.data.stockMovements);
  if (hasTradingProvisioningChangedOriginal())
    throw new Error("Trading provisioning changed original evidence");
  assertHistoricalOtwControls(original.data.controls, provisioned.data.controls, []);
  const parent = { ...input.parent, baselineDigest: provisioned.digest };
  // The new Hadi Properties supplier is an internal resale partner, not
  // another external creditor to transfer. Its zero balance is unchanged.
  const newInternal = setup.relationships
    .filter((p) => p.companyId === input.erpCompanyId)
    .map((p) => ({
      sourceSupplierId: p.partnerSupplierId,
      action: "hold" as const,
      targetSupplierId: null,
      evidence: "New zero-opening internal Properties resale partner from reviewed setup",
    }));
  const otw = { ...input.otw, baselineDigest: provisioned.digest, mappings: [...input.otw.mappings, ...newInternal] };
  const parentPlan = preparePropertiesParentCutoverPlan(provisioned, parent),
    otwPlan = prepareHistoricalOtwPlan(provisioned, otw);
  const hasProvisionedFullGroupPlan = () => parentPlan.data.heldReasons.length ||
    otwPlan.data.groupHeldReasons.length ||
    otwPlan.data.readyContainerIds.length !== otw.containerIds.length;
  if (hasProvisionedFullGroupPlan())
    throw new Error(
      "Provisioned full-group plan still has accounting, identity or supplier holds: " +
        JSON.stringify({
          parent: parentPlan.data.heldReasons,
          group: otwPlan.data.groupHeldReasons,
          suppliers: otwPlan.data.heldSupplierIds,
          containers: otwPlan.data.rows
            .filter((r) => r.heldReasons.length)
            .map((r) => ({ id: r.containerId, reasons: r.heldReasons })),
        })
    );
  const cutover = await applyPropertiesParentCutoverRehearsalTx(
    tx,
    provisioned,
    { parent, otw, expectedParentDigest: parentPlan.digest, expectedOtwDigest: otwPlan.digest },
    input,
    checks
  );
  // Run deferred constraints before reporting success; rolling back
  // without this could hide an error that would occur at real commit.
  await tx.execute(sql.raw("SET CONSTRAINTS ALL IMMEDIATE"));
  const reportAfter = await capturePropertiesConsolidationTx(
    tx,
    input.propertiesCompanyId,
    reportCompanyIds,
    input.asOf,
    strictReportScope
  );
  const independentConsolidation = assertPropertiesCutoverConsolidation(
    reportBefore,
    reportAfter,
    cutover.reportingWorkpaper,
    reportCompanyIds
  );
  if (
    input.expectedOriginalOtwDigest !== undefined &&
    (cutover.convertedContainers !== input.expectedContainerCount ||
      cutover.otwSummary.landedTotal !== input.expectedLandedTotal)
  ) {
    throw new Error("Actual transfer count or landed total differs from the explicitly approved test scope");
  }
  return {
    setup,
    cutover,
    independentConsolidation,
    originalBaselineDigest: original.digest,
    provisionedBaselineDigest: provisioned.digest,
  };
}

export async function rehearsePropertiesParentCutoverWithProvisioning(
  input: ProvisionedCutoverInput,
  checks: CutoverChecks = {}
) {
  if (process.env.NODE_ENV !== "test" || !hasRolePermission(input.role, "system.developer"))
    throw new Error("Dedicated account setup and parent switch are disposable Developer rehearsals only");
  return withPropertiesCutoverAuditScope(input, async (ids) => {
    const result = await runPinnedPropertiesRehearsal((tx) =>
      applyPropertiesCutoverWithProvisioningTx(tx, input, ids, checks)
    );
    return { ...result, rolledBack: true as const, productionActivationAuthorized: false as const };
  });
}

function getStrictReportScope(tx: DbTransaction, checks: CutoverChecks) {
  return isProductionCutoverWriter(tx) || checks.verifyProductionPoReferences === true;
}

function validateContainerCount(selected: number[], input: ProvisionedCutoverInput, total: string) {
  if (selected.length !== input.expectedContainerCount || total !== input.expectedLandedTotal)
    throw new Error("Reviewed test container count or landed total changed");
}
