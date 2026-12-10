import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, sql } from "drizzle-orm";
import { intercompanyAuditEvents } from "@shared/schema";
import { db, pool, type DbTransaction } from "../../db";
import { pinnedDbClient, runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { auditDigest } from "./payment-core/cutoverAuditCore";
import { checkpointCutoverAudit } from "./cutoverAuditResources";
import { withPropertiesCutoverAuditScope, type AuditInput } from "./capture-cutover-baseline/capturePropertiesCutoverBaseline";
import {
  applyPropertiesCutoverWithProvisioningTx,
  type ProvisionedCutoverInput,
} from "./payment-core/propertiesParentCutoverRehearsal";
import { withAuthorizedProductionCutoverWriter } from "./propertiesTestCutoverAuthority";
import { captureProductionGroupPositionTx } from "./payment-core/propertiesCutoverPinnedReports";
import { productionOtwDatabase, productionOtwTarget, type ProductionDatabaseIdentity } from "./historical-receipt/propertiesProductionCutoverApproval";
import { TradingImportError } from "./container-trading-workbook/containerTradingWorkbook";
import { compareProductionOtwPoReferenceCounts, productionOtwPoReferenceCounts } from "./payment-core/verifyOtwPoReferenceScope";

export type ProductionOtwInput = Omit<
  ProvisionedCutoverInput,
  "username" | "expectedContainerCount" | "expectedLandedTotal"
> & {
  expectedOriginalOtwDigest: string;
};
const eventKey = (erpId: number) => "properties-production-otw-cutover:v1:" + erpId;
const EVENT_TYPE = "properties-production-otw-cutover-committed";
const expected = {
  containers: 122,
  landed: "5638609.13",
  suppliers: 21,
  excluded: 2,
  protectedPoReferences: productionOtwPoReferenceCounts.total,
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

export function productionOtwRequestDigest(input: ProductionOtwInput) {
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
    const target = productionOtwTarget();
    let result = null;
    let enabled = false;
    if (candidate || target) {
      const actual = await db.execute<ProductionDatabaseIdentity>(sql`
        SELECT current_database() AS db, system_identifier::text AS cluster,
          NOT pg_is_in_recovery() AS "primary", NOT (rolsuper OR rolbypassrls) AS "rlsRole"
        FROM pg_control_system(), pg_roles WHERE rolname=current_user`);
      const identity = actual.rows[0];
      if (candidate) {
        const origin = candidate.payload as { systemIdentifier?: unknown; database?: unknown };
        if (identity?.cluster === origin.systemIdentifier && identity?.db === origin.database) result = candidate;
      } else enabled = !!productionOtwDatabase(identity);
    }
    return {
      enabled,
      result: result ? publicReceipt(result) : null,
      expected,
    };
  });
}

export async function commitPropertiesProductionOtwCutover(input: ProductionOtwInput) {
  if (!productionOtwTarget() || !hasRolePermission(input.role, "system.developer") || pinnedDbClient()) {
    throw new TradingImportError(403, "Production transfer requires Developer access on the production service");
  }
  const requestDigest = productionOtwRequestDigest(input);
  const scopeDigest = productionOtwScopeDigest(input);
  if (
    input.otw.fullGroup !== true ||
    input.otw.containerIds.length !== expected.containers ||
    new Set(input.otw.containerIds).size !== expected.containers ||
    input.otw.retainedPartnerSuppliers?.length !== expected.excluded
  ) {
    throw new TradingImportError(409, "The exact reviewed OTW scope changed");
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
      // Full-group voucher evidence can exceed the normal interactive query budget.
      // Keep this ceiling local to the cutover transaction and leave lock waits bounded.
      await client.query("SET LOCAL statement_timeout = '120s'");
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
            async (username, database) => {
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
                ids,
                { verifyProductionPoReferences: true }
              );
              const { cutover, independentConsolidation } = execution;
              const summary = cutover.otwSummary;
              const mismatches: string[] = [];
              const compare = (label: string, required: number | string, actual: number | string) => {
                if (actual !== required) mismatches.push(`${label} expected ${required}, actual ${actual}`);
              };
              compare("execution mode", "production", cutover.rehearsalOnly ? "rehearsal" : "production");
              compare("independent consolidation", "pass", independentConsolidation.passed ? "pass" : "fail");
              compare(
                "companies missing from group report",
                0,
                independentConsolidation.companyIds.filter(
                  (id) => !before.companies.some((company) => company.companyId === id)
                ).length
              );
              compare("protected history", "unchanged", summary.protectedHistory.unchanged ? "unchanged" : "changed");
              compare("converted containers", expected.containers, cutover.convertedContainers);
              compare(
                "container identities",
                "exact match",
                auditDigest(ordered(summary.containerIds)) === auditDigest(ordered(input.otw.containerIds))
                  ? "exact match"
                  : "mismatch"
              );
              compare("supplier identities", expected.suppliers, summary.supplierIds.length);
              compare("original PO lines", expected.originalPoLines, summary.originalLineCount);
              if (!cutover.poReferenceScope) {
                mismatches.push("original PO identity coverage was not verified");
              } else {
                mismatches.push(...compareProductionOtwPoReferenceCounts(cutover.poReferenceScope));
              }
              compare("landed total USD", expected.landed, summary.landedTotal);
              if (mismatches.length) {
                throw new Error("Production OTW accounting or history verification failed: " + mismatches.join("; "));
              }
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
                version: "properties-production-otw-v1",
                authorizationMode: "authenticated-developer-direct",
                requestDigest,
                scopeDigest,
                committed: true,
                releaseCommit: database.releaseCommit,
                database: database.database,
                systemIdentifier: database.systemIdentifier,
                asOf: input.asOf,
                backup: null,
                accounting: { method: "transaction-revalidation", actorUserId: input.userId },
                actorUserId: input.userId,
                baselineDigest: execution.originalBaselineDigest,
                parentPlanDigest: cutover.planDigest,
                otwPlanDigest: cutover.otwPlanDigest,
                independentConsolidation,
                otwSummary: summary,
                topology: cutover.topology,
                groupNetPosition: { before: before.totals, after: after.totals, companyScopeDigest: scope(before) },
                archivedPoCount: cutover.archivedPoCount,
                poReferenceScope: cutover.poReferenceScope,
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
