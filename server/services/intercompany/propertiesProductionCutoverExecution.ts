import { and, eq, sql } from "drizzle-orm";
import { intercompanyAuditEvents } from "@shared/schema";
import { db, pool, type DbTransaction } from "../../db";
import { pinnedDbClient, runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { auditDigest } from "./cutoverAuditCore";
import { checkpointCutoverAudit } from "./cutoverAuditResources";
import { withPropertiesCutoverAuditScope, type AuditInput } from "./capturePropertiesCutoverBaseline";
import {
  applyPropertiesCutoverWithProvisioningTx,
  type ProvisionedCutoverInput,
} from "./propertiesParentCutoverRehearsal";
import { withAuthorizedProductionCutoverWriter } from "./propertiesTestCutoverAuthority";
import { captureProductionGroupPositionTx } from "./propertiesCutoverPinnedReports";
import { PRODUCTION_OTW_CONFIRMATION, productionOtwApproval } from "./propertiesProductionCutoverApproval";
import { TradingImportError } from "./containerTradingWorkbook";

export type ProductionOtwInput = Omit<
  ProvisionedCutoverInput,
  "username" | "expectedContainerCount" | "expectedLandedTotal"
> & {
  confirmation: typeof PRODUCTION_OTW_CONFIRMATION;
  approvalId: string;
  expectedOriginalOtwDigest: string;
};
const eventKey = (erpId: number) => "properties-production-otw-cutover:v1:" + erpId;
const EVENT_TYPE = "properties-production-otw-cutover-committed";
const expected = {
  containers: 122,
  landed: "5638609.13",
  suppliers: 21,
  excluded: 2,
  protectedPoReferences: 577,
  originalPoLines: 11100,
} as const;
const ordered = (ids: number[]) => [...ids].sort((a, b) => a - b);

async function recorded(executor: typeof db | DbTransaction, input: AuditInput) {
  const [event] = await executor
    .select({
      id: intercompanyAuditEvents.id,
      payload: intercompanyAuditEvents.payload,
      createdAt: intercompanyAuditEvents.createdAt,
    })
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.eventKey, eventKey(input.erpCompanyId)),
        eq(intercompanyAuditEvents.sourceCompanyId, input.propertiesCompanyId),
        eq(intercompanyAuditEvents.eventType, EVENT_TYPE)
      )
    );
  return event ?? null;
}

export function productionOtwRequestDigest(input: Omit<ProductionOtwInput, "confirmation" | "approvalId">) {
  return auditDigest({
    version: "properties-production-otw-v1",
    operatorUserId: input.userId,
    propertiesCompanyId: input.propertiesCompanyId,
    erpCompanyId: input.erpCompanyId,
    asOf: input.asOf,
    parent: input.parent,
    otw: input.otw,
    expectedOriginalParentDigest: input.expectedOriginalParentDigest,
    expectedOriginalOtwDigest: input.expectedOriginalOtwDigest,
    expectedProvisioningDigest: input.expectedProvisioningDigest,
    provisioningEvidence: input.provisioningEvidence,
  });
}

export function productionOtwScopeDigest(input: Pick<ProductionOtwInput, "otw">) {
  return auditDigest({
    containerIds: ordered(input.otw.containerIds),
    retained: [...(input.otw.retainedPartnerSuppliers ?? [])]
      .sort((a, b) => a.sourceSupplierId - b.sourceSupplierId)
      .map(({ sourceSupplierId, partnerCompanyId }) => ({ sourceSupplierId, partnerCompanyId })),
  });
}

function publicReceipt(event: NonNullable<Awaited<ReturnType<typeof recorded>>>) {
  const payload = event.payload as {
    committed?: unknown;
    groupNetPosition?: { before?: { netPosition?: unknown }; after?: { netPosition?: unknown } };
  };
  const before = payload.groupNetPosition?.before?.netPosition;
  const after = payload.groupNetPosition?.after?.netPosition;
  if (payload.committed !== true || typeof before !== "number" || !Number.isFinite(before) || before !== after)
    throw new Error("Committed production receipt cannot be verified");
  return {
    id: event.id,
    createdAt: event.createdAt,
    payload: {
      committed: true as const,
      groupNetPosition: { before: { netPosition: before }, after: { netPosition: before } },
    },
  };
}

export async function readPropertiesProductionCutoverStatus(input: AuditInput) {
  return withPropertiesCutoverAuditScope(input, async () => {
    const candidate = await recorded(db, input);
    let result = null;
    if (candidate) {
      const origin = candidate.payload as { systemIdentifier?: unknown; database?: unknown };
      const actual = await db.execute<{ cluster: string; db: string }>(sql`
        SELECT system_identifier::text AS cluster, current_database() AS db FROM pg_control_system()`);
      const identity = actual.rows[0];
      if (identity?.cluster === origin.systemIdentifier && identity?.db === origin.database) result = candidate;
    }
    const approval = productionOtwApproval();
    const enabled =
      !result &&
      !!approval &&
      approval.operatorUserId === input.userId &&
      approval.erpCompanyId === input.erpCompanyId &&
      approval.propertiesCompanyId === input.propertiesCompanyId;
    return {
      enabled,
      result: result ? publicReceipt(result) : null,
      approvalId: enabled ? approval.approvalId : null,
      expected,
    };
  });
}

export async function commitPropertiesProductionOtwCutover(input: ProductionOtwInput) {
  const approval = productionOtwApproval();
  if (
    !approval ||
    input.role !== "Developer" ||
    pinnedDbClient() ||
    approval.approvalId !== input.approvalId ||
    approval.operatorUserId !== input.userId ||
    approval.erpCompanyId !== input.erpCompanyId ||
    approval.propertiesCompanyId !== input.propertiesCompanyId ||
    input.confirmation !== PRODUCTION_OTW_CONFIRMATION
  ) {
    throw new TradingImportError(
      403,
      "Production transfer is locked pending verified backup, fresh accounting approval and release authorization"
    );
  }
  const requestDigest = productionOtwRequestDigest(input);
  const scopeDigest = productionOtwScopeDigest(input);
  if (
    requestDigest !== approval.requestDigest ||
    scopeDigest !== approval.scopeDigest ||
    input.otw.fullGroup !== true ||
    input.otw.containerIds.length !== expected.containers ||
    new Set(input.otw.containerIds).size !== expected.containers ||
    input.otw.retainedPartnerSuppliers?.length !== expected.excluded
  ) {
    throw new TradingImportError(409, "The reviewed production approval or exact OTW scope changed");
  }
  return withPropertiesCutoverAuditScope(input, async (ids) => {
    const client = await pool.connect();
    let committed = false;
    try {
      await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
      await client.query("SET LOCAL lock_timeout = '15s'");
      const lock = await client.query<{ acquired: boolean }>(
        "SELECT pg_try_advisory_xact_lock(hashtext('properties-parent-cutover')) AS acquired"
      );
      if (!lock.rows[0]?.acquired) throw new TradingImportError(409, "A historical cutover is already running");
      const result = await runWithPinnedDbClient(client, () =>
        db.transaction(async (tx) => {
          await assertTransactionCompanyScope(tx, input.propertiesCompanyId);
          const prior = await recorded(tx, input);
          if (prior)
            throw new TradingImportError(
              409,
              "Production transfer is already committed; read permanent transfer status"
            );
          return withAuthorizedProductionCutoverWriter(
            tx,
            { ...input, username: "" },
            approval.approvalId,
            async (username) => {
              const before = await captureProductionGroupPositionTx(tx, input.propertiesCompanyId, ids, input.asOf);
              if (!before.companyCount || !Number.isFinite(before.totals.netPosition))
                throw new Error("Missing canonical group position");
              const execution = await applyPropertiesCutoverWithProvisioningTx(
                tx,
                {
                  ...input,
                  username,
                  expectedContainerCount: expected.containers,
                  expectedLandedTotal: expected.landed,
                },
                ids
              );
              const { cutover, independentConsolidation } = execution;
              const summary = cutover.otwSummary;
              if (
                cutover.rehearsalOnly ||
                !independentConsolidation.passed ||
                independentConsolidation.companyIds.some(
                  (id) => !before.companies.some((company) => company.companyId === id)
                ) ||
                !summary.protectedHistory.unchanged ||
                cutover.convertedContainers !== expected.containers ||
                auditDigest(ordered(summary.containerIds)) !== auditDigest(ordered(input.otw.containerIds)) ||
                summary.supplierIds.length !== expected.suppliers ||
                summary.originalLineCount !== expected.originalPoLines ||
                cutover.archivedPoCount !== expected.protectedPoReferences ||
                summary.landedTotal !== expected.landed
              )
                throw new Error("Production OTW accounting or history verification failed");
              const after = await captureProductionGroupPositionTx(tx, input.propertiesCompanyId, ids, input.asOf);
              const scope = (report: typeof before) =>
                auditDigest(ordered(report.companies.map((company) => company.companyId)));
              if (
                !Number.isFinite(after.totals.netPosition) ||
                before.totals.netPosition !== after.totals.netPosition ||
                scope(before) !== scope(after)
              )
                throw new Error("Canonical group net position changed; production OTW cutover rolled back");
              await assertTransactionCompanyScope(tx, input.propertiesCompanyId);
              const payload = {
                version: approval.version,
                approvalId: approval.approvalId,
                requestDigest,
                scopeDigest,
                committed: true,
                releaseCommit: approval.releaseCommit,
                database: approval.database,
                systemIdentifier: approval.systemIdentifier,
                asOf: input.asOf,
                backup: approval.backup,
                accounting: approval.accounting,
                actorUserId: input.userId,
                baselineDigest: execution.originalBaselineDigest,
                parentPlanDigest: cutover.planDigest,
                otwPlanDigest: cutover.otwPlanDigest,
                independentConsolidation,
                otwSummary: summary,
                topology: cutover.topology,
                groupNetPosition: { before: before.totals, after: after.totals, companyScopeDigest: scope(before) },
                archivedPoCount: cutover.archivedPoCount,
              };
              const [event] = await tx
                .insert(intercompanyAuditEvents)
                .values({
                  eventKey: eventKey(input.erpCompanyId),
                  eventType: EVENT_TYPE,
                  sourceCompanyId: input.propertiesCompanyId,
                  actorUserId: input.userId,
                  sourceReference: String(input.erpCompanyId),
                  payload,
                })
                .returning({
                  id: intercompanyAuditEvents.id,
                  payload: intercompanyAuditEvents.payload,
                  createdAt: intercompanyAuditEvents.createdAt,
                });
              await tx.execute(sql.raw("SET CONSTRAINTS ALL IMMEDIATE"));
              return event;
            }
          );
        })
      );
      if (!result) throw new Error("Production transfer did not produce a durable receipt");
      const receipt = publicReceipt(result);
      checkpointCutoverAudit();
      // Never retry automatically. On a lost COMMIT response only the durable
      // status endpoint can establish whether the commit succeeded.
      if (productionOtwApproval()?.approvalId !== approval.approvalId)
        throw new TradingImportError(409, "Production approval expired before commit");
      const completion = await client.query("COMMIT");
      if (completion.command !== "COMMIT")
        throw new Error("Production commit could not be confirmed; check permanent status");
      committed = true;
      return { ...receipt, committed: true as const };
    } finally {
      if (!committed) {
        try {
          await client.query("ROLLBACK");
        } finally {
          client.release(true);
        }
      } else client.release();
    }
  });
}
