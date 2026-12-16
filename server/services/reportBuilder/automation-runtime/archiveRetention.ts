import { and, eq, gt, lte, isNull, inArray, sql } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../../db";
import {
  reportArtifacts,
  reportRuns,
  reportTemplateVersions,
  reportDeliveries,
  reportAuditEvents,
} from "@shared/schema";
import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import { assertIndependentReportTransaction } from "../source-engine/sourceEngine";
import { ARCHIVE_LIMITS as L } from "@shared/reportBuilder/archiveCommands";
import { parsePrivateReportKey, type PrivateArchiveStore } from "../automation-grant/privateReportStore";
import { TemplateError } from "../templateAccess";
import { defined } from "@shared/defined";
export interface ArchiveMaintenanceGrant {
  actorId: string;
  canMaintainArchive(companyId: number): Promise<boolean>;
}
async function maintenanceOwner(grant: ArchiveMaintenanceGrant) {
  assertIndependentReportTransaction();
  const scope = getDatabaseScopeRuntimeContext();
  if (
    !scope ||
    scope.kind !== "tenant" ||
    !grant?.actorId ||
    typeof grant.canMaintainArchive !== "function" ||
    (await grant.canMaintainArchive(scope.companyId)) !== true
  )
    throw new TemplateError("FORBIDDEN", "Archive maintenance denied");
  return scope.companyId;
}
type Artifact = typeof reportArtifacts.$inferSelect;
export function retentionEligible(
  input: {
    kind: string;
    expiresAt: Date | null;
    deletedAt: Date | null;
    templateReferences: number;
    runReferences: number;
    activeDeliveryCount: number;
    activeRunCount: number;
  },
  now: Date
) {
  // Never automatically collect template layouts, even if unreferenced:
  // they may be undergoing import or version restoration. Preserve all versions.
  return (
    input.kind === "generated" &&
    !!input.expiresAt &&
    input.expiresAt <= now &&
    input.templateReferences === 0 &&
    input.runReferences <= 1 &&
    input.activeDeliveryCount === 0 &&
    input.activeRunCount === 0
  );
}
async function audit(
  tx: DatabaseOrTransaction,
  companyId: number,
  id: string,
  grant: ArchiveMaintenanceGrant,
  action: string
) {
  await tx
    .insert(reportAuditEvents)
    .values({ companyId, actorId: grant.actorId, entityType: "report-artifact", entityId: id, action, metadata: {} });
}
async function tombstone(candidate: Artifact, companyId: number, grant: ArchiveMaintenanceGrant, now: Date) {
  const parsed = parsePrivateReportKey(companyId, candidate.storageKey);
  if (parsed.kind !== "generated" || parsed.artifactId !== candidate.id) return null;
  return db.transaction(async (tx) => {
    // Follow delivery lock order: run before artifact. The artifact cannot be
    // reused by a new run via any supported service. Never unlink in a DB tx.
    const runs = await tx
      .select()
      .from(reportRuns)
      .where(and(eq(reportRuns.companyId, companyId), eq(reportRuns.artifactId, candidate.id)))
      .orderBy(reportRuns.id)
      .limit(2)
      .for("update");
    if (runs.some((r) => r.id !== parsed.runId)) return null;
    const [row] = await tx
      .select()
      .from(reportArtifacts)
      .where(and(eq(reportArtifacts.companyId, companyId), eq(reportArtifacts.id, candidate.id)))
      .limit(1)
      .for("update");
    if (!row || row.storageKey !== candidate.storageKey) return null;
    const refs = await tx
      .select({ id: reportTemplateVersions.id })
      .from(reportTemplateVersions)
      .where(and(eq(reportTemplateVersions.companyId, companyId), eq(reportTemplateVersions.sourceArtifactId, row.id)))
      .limit(1);
    const pending = runs.length
      ? await tx
          .select({ id: reportDeliveries.id })
          .from(reportDeliveries)
          .where(
            and(
              eq(reportDeliveries.companyId, companyId),
              inArray(
                reportDeliveries.runId,
                runs.map((r) => r.id)
              ),
              inArray(reportDeliveries.state, ["queued", "sending"])
            )
          )
          .limit(1)
      : [];
    if (
      !retentionEligible(
        {
          kind: row.kind,
          expiresAt: row.expiresAt,
          deletedAt: row.deletedAt,
          templateReferences: refs.length,
          runReferences: runs.length,
          activeDeliveryCount: pending.length,
          activeRunCount: runs.filter((r) => ["queued", "running"].includes(r.state)).length,
        },
        now
      )
    )
      return null;
    if (!row.deletedAt) {
      await tx
        .update(reportArtifacts)
        .set({ deletedAt: now })
        .where(
          and(
            eq(reportArtifacts.companyId, companyId),
            eq(reportArtifacts.id, row.id),
            isNull(reportArtifacts.deletedAt)
          )
        );
      await audit(tx, companyId, row.id, grant, "retention-tombstoned");
    }
    return row;
  });
}
export async function sweepExpiredReportArtifacts(
  grant: ArchiveMaintenanceGrant,
  store: PrivateArchiveStore,
  after?: string
) {
  const companyId = await maintenanceOwner(grant),
    now = new Date();
  const rows = await db
    .select()
    .from(reportArtifacts)
    .where(
      and(
        eq(reportArtifacts.companyId, companyId),
        eq(reportArtifacts.kind, "generated"),
        lte(reportArtifacts.expiresAt, now),
        after ? gt(reportArtifacts.id, after) : undefined,
        sql`NOT EXISTS (SELECT 1 FROM report_audit_events a WHERE a.company_id = ${reportArtifacts.companyId} AND a.entity_type = 'report-artifact' AND a.entity_id = ${reportArtifacts.id} AND a.action = 'retention-removed')`
      )
    )
    .orderBy(reportArtifacts.id)
    .limit(L.batch + 1);
  const result = { removed: 0, protected: 0, failed: 0, next: null as string | null };
  const page = rows.slice(0, L.batch);
  for (const candidate of page) {
    try {
      await maintenanceOwner(grant);
      const row = await tombstone(candidate, companyId, grant, now);
      if (!row) {
        result.protected++;
        continue;
      }
      await maintenanceOwner(grant);
      // Tombstone committed before unlink. Failure leaves a retryable marker;
      // metadata and the report run remain for audit/history.
      await store.remove({ companyId, key: row.storageKey });
      await db.transaction((tx) => audit(tx, companyId, row.id, grant, "retention-removed"));
      result.removed++;
    } catch {
      result.failed++;
    }
  }
  if (rows.length > L.batch) result.next = defined(page.at(-1), "last retention candidate").id;
  return result;
}
/** Orphans are reported, never automatically removed. Object write may precede
 * a metadata commit whose result is unknown; age alone cannot prove abandonment.
 * Operator inventory must be bounded and scoped to the private mount.
 */
export async function inspectReportOrphans(
  keys: readonly string[],
  grant: ArchiveMaintenanceGrant,
  store: PrivateArchiveStore
) {
  const companyId = await maintenanceOwner(grant);
  if (keys.length > L.batch || new Set(keys).size !== keys.length)
    throw new TemplateError("LIMIT", "Orphan inventory limit");
  const cutoff = Date.now() - L.orphanAgeHours * 3600000;
  const results: { key: string; state: "referenced" | "missing" | "young" | "orphan-candidate" }[] = [];
  for (const key of keys) {
    parsePrivateReportKey(companyId, key);
    const [row] = await db
      .select({ id: reportArtifacts.id })
      .from(reportArtifacts)
      .where(and(eq(reportArtifacts.companyId, companyId), eq(reportArtifacts.storageKey, key)))
      .limit(1);
    if (row) {
      results.push({ key, state: "referenced" });
      continue;
    }
    const info = await store.inspect({ companyId, key });
    results.push({ key, state: !info ? "missing" : info.modifiedAt.getTime() > cutoff ? "young" : "orphan-candidate" });
  }
  return results;
}
