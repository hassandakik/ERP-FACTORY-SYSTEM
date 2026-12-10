import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, sql } from "drizzle-orm";
import { intercompanyAuditEvents } from "@shared/schema";
import { db, pool, type DbTransaction } from "../../db";
import { pinnedDbClient, runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { withPropertiesCutoverAuditScope, type AuditInput } from "./capture-cutover-baseline/capturePropertiesCutoverBaseline";
import { applyPropertiesCutoverWithProvisioningTx, type ProvisionedCutoverInput } from "./payment-core/propertiesParentCutoverRehearsal";
import { auditDigest } from "./payment-core/cutoverAuditCore";
import { checkpointCutoverAudit } from "./cutoverAuditResources";
import { TradingImportError } from "./container-trading-workbook/containerTradingWorkbook";
import {
  assertTestCutoverDatabase, testCutoverTarget, TEST_CUTOVER_CONFIRMATION, withAuthorizedTestCutoverWriter,
} from "./propertiesTestCutoverAuthority";

export type TestCutoverInput = Omit<ProvisionedCutoverInput, "username"> & {
  expectedOriginalOtwDigest: string; expectedContainerCount: number; expectedLandedTotal: string;
  confirmation: string; backupReference: string;
};

const eventKey = (erpCompanyId: number) => "properties-isolated-test-cutover:v1:" + erpCompanyId;
const EVENT_TYPE = "properties-isolated-test-cutover-committed";

async function recordedResult(executor: typeof db | DbTransaction, propertiesId: number, erpId: number) {
  const [event] = await executor.select({
    id: intercompanyAuditEvents.id, payload: intercompanyAuditEvents.payload, createdAt: intercompanyAuditEvents.createdAt,
  }).from(intercompanyAuditEvents).where(and(
    eq(intercompanyAuditEvents.eventKey, eventKey(erpId)),
    eq(intercompanyAuditEvents.sourceCompanyId, propertiesId),
    eq(intercompanyAuditEvents.eventType, EVENT_TYPE)
  ));
  return event ?? null;
}

export async function readPropertiesTestCutoverStatus(input: AuditInput) {
  const target = testCutoverTarget();
  if (!target) return { enabled: false as const, result: null, message: "Permanent transfers are disabled on this service." };
  return withPropertiesCutoverAuditScope(input, async () => {
    const actual = await db.execute<{ db: string }>(sql`SELECT current_database() AS db`);
    const database = assertTestCutoverDatabase(actual.rows[0]?.db ?? "");
    const result = await recordedResult(db, input.propertiesCompanyId, input.erpCompanyId);
    return { enabled: true as const, database, result };
  });
}

/** Permanent writes are deliberately available ONLY on the operator-configured
 * isolated test database. There is no production activation path. This function
 * owns the one physical transaction: the audit event and the entire group
 * cutover either commit together, or neither commits.
 */
export async function commitPropertiesTestCutover(input: TestCutoverInput) {
  if (!testCutoverTarget() || !hasRolePermission(input.role, "system.developer") || pinnedDbClient()) {
    throw new TradingImportError(403, "Permanent cutover is restricted to the explicitly configured isolated test database");
  }
  if (input.confirmation !== TEST_CUTOVER_CONFIRMATION || input.backupReference.trim().length < 8 ||
      input.backupReference.length > 2000 || input.otw.fullGroup !== true) {
    throw new TradingImportError(400, "Explicit complete-group test transfer confirmation and a recoverable test backup reference are required");
  }
  if (!/^[a-f0-9]{64}$/.test(input.expectedOriginalOtwDigest) ||
      !Number.isSafeInteger(input.expectedContainerCount) || input.expectedContainerCount < 1 ||
      input.expectedContainerCount > 200 || !/^\d+\.\d{2}$/.test(input.expectedLandedTotal)) {
    throw new TradingImportError(400, "Missing exact reviewed test scope or OTW preview digest");
  }
  const requestDigest = auditDigest({
    version: "properties-isolated-test-cutover-v1", propertiesCompanyId: input.propertiesCompanyId,
    erpCompanyId: input.erpCompanyId, asOf: input.asOf, parent: input.parent, otw: input.otw,
    expectedOriginalParentDigest: input.expectedOriginalParentDigest, expectedOriginalOtwDigest: input.expectedOriginalOtwDigest,
    expectedProvisioningDigest: input.expectedProvisioningDigest, provisioningEvidence: input.provisioningEvidence,
    expectedContainerCount: input.expectedContainerCount, expectedLandedTotal: input.expectedLandedTotal,
    backupReference: input.backupReference.trim(),
  });
  return withPropertiesCutoverAuditScope(input, async ids => {
    const client = await pool.connect();
    let committed = false;
    try {
      await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
      await client.query("SET LOCAL lock_timeout = '15s'");
      // The cutover advisory lock is shared with the rollback-only engine.
      // Reject concurrent attempts, never submit an automatic retry.
      const lock = await client.query<{ acquired: boolean }>("SELECT pg_try_advisory_xact_lock(hashtext('properties-parent-cutover')) AS acquired");
      if (!lock.rows[0]?.acquired) throw new TradingImportError(409, "A historical cutover is already running");
      const result = await runWithPinnedDbClient(client, () => db.transaction(async tx => {
        await assertTransactionCompanyScope(tx, input.propertiesCompanyId);
        return withAuthorizedTestCutoverWriter(tx, { userId: input.userId, role: input.role, username: "" }, async (username, database) => {
          const previous = await recordedResult(tx, input.propertiesCompanyId, input.erpCompanyId);
          if (previous) {
            const payload = previous.payload as { requestDigest?: string };
            if (payload.requestDigest !== requestDigest) throw new TradingImportError(409, "This test database already has a committed cutover. Review its result or restore the original test backup.");
            return { ...previous, replayed: true as const };
          }
          const execution = await applyPropertiesCutoverWithProvisioningTx(tx, { ...input, username }, ids);
          if (!execution.independentConsolidation.passed || execution.cutover.rehearsalOnly ||
              !execution.cutover.otwSummary.protectedHistory.unchanged) {
            throw new Error("Complete test transfer reconciliation did not pass");
          }
          await assertTransactionCompanyScope(tx, input.propertiesCompanyId);
          const payload = {
            version: "properties-isolated-test-cutover-v1", requestDigest, database,
            scope: "unreceived-otw-only", committed: true, productionActivationAuthorized: false,
            baselineDigest: execution.originalBaselineDigest, provisionedBaselineDigest: execution.provisionedBaselineDigest,
            parentPlanDigest: execution.cutover.planDigest, otwPlanDigest: execution.cutover.otwPlanDigest,
            asOf: input.asOf, backupReference: input.backupReference.trim(),
            backupIndependentlyVerified: false,
            convertedContainers: execution.cutover.convertedContainers,
            otwSummary: execution.cutover.otwSummary, topology: execution.cutover.topology,
            independentConsolidation: execution.independentConsolidation,
            reportingWorkpaper: execution.cutover.reportingWorkpaper,
            setup: execution.setup, actorUserId: input.userId,
          };
          checkpointCutoverAudit();
          const [event] = await tx.insert(intercompanyAuditEvents).values({
            eventKey: eventKey(input.erpCompanyId), eventType: EVENT_TYPE,
            sourceCompanyId: input.propertiesCompanyId, actorUserId: input.userId,
            sourceReference: String(input.erpCompanyId), payload,
          }).returning({ id: intercompanyAuditEvents.id, payload: intercompanyAuditEvents.payload, createdAt: intercompanyAuditEvents.createdAt });
          await tx.execute(sql.raw("SET CONSTRAINTS ALL IMMEDIATE"));
          return { ...event, replayed: false as const };
        });
      }));
      checkpointCutoverAudit();
      const completion = await client.query("COMMIT");
      if (completion.command !== "COMMIT") throw new Error("Database did not confirm the test transfer COMMIT");
      committed = true;
      return { ...result, committed: true as const, productionActivationAuthorized: false as const };
    } finally {
      if (!committed) {
        try { await client.query("ROLLBACK"); } finally { client.release(true); }
      } else {
        client.release();
      }
    }
  });
}
