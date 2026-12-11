import { and, eq } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import { reportRuns, reportArtifacts, reportRunValidations } from "@shared/schema";
import {
  qualityEvidenceSchema,
  publicationPreviewEligible,
  type PublicationPreviewInput,
} from "@shared/reportBuilder/quality";
import { TemplateError, type TemplateContext } from "../templateAccess";
function unavailable(): never {
  throw new TemplateError("NOT_READY", "A current validated preview of this draft is required");
}
type PreviewRun = typeof reportRuns.$inferSelect;
type PreviewArtifact = typeof reportArtifacts.$inferSelect;

async function readPreviewRun(
  tx: DatabaseOrTransaction,
  context: TemplateContext,
  input: PublicationPreviewInput,
  lock: boolean
) {
  const query = tx
    .select()
    .from(reportRuns)
    .where(and(eq(reportRuns.companyId, context.companyId), eq(reportRuns.id, input.previewRunId)))
    .limit(1);
  const [run] = await (lock ? query.for("update") : query);
  return run;
}

async function readPreviewArtifact(
  tx: DatabaseOrTransaction,
  context: TemplateContext,
  artifactId: string,
  lock: boolean
) {
  const artifactQuery = tx
    .select()
    .from(reportArtifacts)
    .where(and(eq(reportArtifacts.companyId, context.companyId), eq(reportArtifacts.id, artifactId)))
    .limit(1);
  const [artifact] = await (lock ? artifactQuery.for("update") : artifactQuery);
  return artifact;
}

/** Live generated artifact whose digest matches the preview and which the actor may still use. */
async function artifactUsable(
  artifact: PreviewArtifact | undefined,
  run: PreviewRun,
  context: TemplateContext,
  now: Date
): Promise<boolean> {
  if (
    !artifact ||
    artifact.kind !== "generated" ||
    artifact.deletedAt ||
    !artifact.expiresAt ||
    artifact.expiresAt <= now ||
    artifact.sha256 !== run.snapshotMetadata.artifactSha256 ||
    typeof context.grant.canUseArtifact !== "function"
  )
    return false;
  return (await context.grant.canUseArtifact(context.companyId, artifact.id)) === true;
}

/** Exactly one gate pass, no errors, and the same warning count the quality evidence recorded. */
async function verifyPreviewValidations(tx: DatabaseOrTransaction, context: TemplateContext, run: PreviewRun) {
  const validations = await tx
    .select({ code: reportRunValidations.code, severity: reportRunValidations.severity })
    .from(reportRunValidations)
    .where(and(eq(reportRunValidations.companyId, context.companyId), eq(reportRunValidations.runId, run.id)))
    .limit(132);
  const quality = qualityEvidenceSchema.parse(run.snapshotMetadata.quality);
  if (
    validations.length >= 132 ||
    validations.some((v) => v.severity === "error") ||
    validations.filter((v) => v.code === "QUALITY_GATE_PASSED" && v.severity === "pass").length !== 1 ||
    validations.filter((v) => v.severity === "warning" && v.code !== "PREVIEW_NOT_APPROVED_FOR_DELIVERY").length !==
      quality.warningCount
  )
    return unavailable();
  return quality;
}

/** Final transaction rechecks the same persisted preview under row locks.
 * Call after the parent template lock; no filesystem/network work here.
 */
export async function readPublicationEvidence(
  tx: DatabaseOrTransaction,
  context: TemplateContext,
  input: PublicationPreviewInput,
  lock = false
) {
  const run = await readPreviewRun(tx, context, input, lock);
  const now = new Date();
  if (
    !run ||
    !run.artifactId ||
    !publicationPreviewEligible({ ...run, metadata: run.snapshotMetadata }, { ...input, actorId: context.actorId }, now)
  )
    return unavailable();
  const artifact = await readPreviewArtifact(tx, context, run.artifactId, lock);
  if (!artifact || !(await artifactUsable(artifact, run, context, now))) return unavailable();
  const quality = await verifyPreviewValidations(tx, context, run);
  return {
    runId: run.id,
    artifactId: artifact.id,
    artifactSha256: artifact.sha256,
    quality,
    reportingDate: String(run.snapshotMetadata.reportingDate),
    timezone: run.timezone,
  };
}
