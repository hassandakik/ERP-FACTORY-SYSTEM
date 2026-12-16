import { and, eq } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import { reportRuns, reportSchedules, reportRunValidations } from "@shared/schema";
import { qualityEvidenceSchema, qualityMatches } from "@shared/reportBuilder/quality";
import { TemplateError } from "../templateAccess";
import { TemplateRepository } from "../automation-grant/templateRepository";
import type { loadReadableRun } from "../automation-grant/runAccess";
import type { DeliveryGrant, DeliveryRun } from "../automation-grant/deliveryAccess";
import { defined } from "@shared/defined";

type LoadedRun = Awaited<ReturnType<typeof loadReadableRun>>;
const unavailable = (): never => {
  throw new TemplateError("FORBIDDEN", "Validated report unavailable");
};

async function lockDeliverySchedule(tx: DatabaseOrTransaction, loaded: LoadedRun, actorId: string): Promise<void> {
  const original = loaded.run;
  if (original.mode !== "scheduled") return;
  const [schedule] = await tx
    .select()
    .from(reportSchedules)
    .where(
      and(
        eq(reportSchedules.companyId, loaded.context.companyId),
        eq(reportSchedules.id, defined(original.scheduleId, "scheduled run schedule id")),
        eq(reportSchedules.templateId, original.templateId)
      )
    )
    .limit(1)
    .for("update");
  if (
    !schedule ||
    !schedule.enabled ||
    schedule.versionId !== original.versionId ||
    schedule.principalUserId !== actorId ||
    schedule.updatedAt.toISOString() !== original.snapshotMetadata.scheduleRevision
  ) {
    throw new TemplateError("CONFLICT", "Schedule changed");
  }
}

function assertDeliveryIdentity(run: DeliveryRun, loaded: LoadedRun, actorId: string): void {
  if (
    run.state !== "validated" ||
    run.mode === "preview" ||
    run.principalUserId !== actorId ||
    run.artifactId !== loaded.artifact.id ||
    run.versionId !== loaded.run.versionId
  )
    unavailable();
}

function assertDeliveryArtifact(run: DeliveryRun, loaded: LoadedRun): void {
  const { artifact, run: original } = loaded;
  if (
    run.snapshotMetadata.artifactSha256 !== artifact.sha256 ||
    JSON.stringify(run.snapshotMetadata.companyIds) !== JSON.stringify(original.snapshotMetadata.companyIds) ||
    !artifact.expiresAt ||
    artifact.expiresAt <= new Date()
  )
    unavailable();
}

async function assertDeliveryQuality(
  tx: DatabaseOrTransaction,
  run: DeliveryRun,
  artifactSha256: string
): Promise<void> {
  const quality = qualityEvidenceSchema.safeParse(run.snapshotMetadata.quality);
  if (!qualityMatches(run.snapshotMetadata, artifactSha256) || !quality.success || quality.data.warningCount !== 0) {
    throw new TemplateError("NOT_READY", "Delivery requires current warning-free validation");
  }
  const errors = await tx
    .select({ id: reportRunValidations.id })
    .from(reportRunValidations)
    .where(
      and(
        eq(reportRunValidations.companyId, run.companyId),
        eq(reportRunValidations.runId, run.id),
        eq(reportRunValidations.severity, "error")
      )
    )
    .limit(1);
  if (errors.length) throw new TemplateError("NOT_READY", "Report has validation errors");
  const passes = await tx
    .select({ id: reportRunValidations.id })
    .from(reportRunValidations)
    .where(
      and(
        eq(reportRunValidations.companyId, run.companyId),
        eq(reportRunValidations.runId, run.id),
        eq(reportRunValidations.severity, "pass"),
        eq(reportRunValidations.code, "QUALITY_GATE_PASSED")
      )
    )
    .limit(2);
  if (passes.length !== 1) throw new TemplateError("NOT_READY", "Mandatory quality pass record unavailable");
}

/** Keep the shared writer lock order: parent template, schedule, then run. */
export async function assertDeliveryRunLocked(tx: DatabaseOrTransaction, loaded: LoadedRun, grant: DeliveryGrant) {
  const repo = new TemplateRepository(tx, loaded.context);
  const template = await repo.getTemplate(loaded.run.templateId, true);
  if (template.archived) throw new TemplateError("ARCHIVED", "Template archived");
  await lockDeliverySchedule(tx, loaded, grant.actorId);
  const [run] = await tx
    .select()
    .from(reportRuns)
    .where(and(eq(reportRuns.companyId, loaded.context.companyId), eq(reportRuns.id, loaded.run.id)))
    .limit(1)
    .for("update");
  if (!run) return unavailable();
  assertDeliveryIdentity(run, loaded, grant.actorId);
  assertDeliveryArtifact(run, loaded);
  await assertDeliveryQuality(tx, run, loaded.artifact.sha256);
  return run;
}
