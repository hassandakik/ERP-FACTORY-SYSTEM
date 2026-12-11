import type { z } from "zod";
import { db } from "../../../db";
import {
  createTemplateSchema,
  saveTemplateDraftSchema,
  publishTemplateSchema,
  copyTemplateSchema,
  restoreTemplateVersionSchema,
  changeTemplateMetadataSchema,
  archiveTemplateSchema,
} from "@shared/reportBuilder/templateCommands";
import { blankTemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import {
  authorizeDefinition,
  parseCommand,
  templateContext,
  TemplateError,
  type TemplateContext,
  type TemplateGrant,
  assertManualInputsOwnedBy,
  rebindManualInputs,
} from "../templateAccess";
import {
  TemplateRepository,
  readDefinition,
  assertDefinitionSize,
  summarizeVersion,
  type TemplateRow,
  type VersionRow,
} from "../automation-grant/templateRepository";
import { templateReadinessIssues } from "../financial-amounts/templateValidation";
import { readPublicationEvidence } from "./publicationQuality";
import { sha256 } from "../automation-grant/snapshotProvenance";

function active(row: TemplateRow): void {
  if (row.archived) throw new TemplateError("ARCHIVED", "Archived template must be restored first");
}
function expectedVersion(row: VersionRow, expected: string): void {
  if (row.id !== expected)
    throw new TemplateError("CONFLICT", "A newer template version exists; refresh before editing");
}
function expectedMetadata(row: TemplateRow, expected: string): void {
  if (row.updatedAt.getTime() !== Date.parse(expected))
    throw new TemplateError("CONFLICT", "Template metadata changed; refresh first");
}

/** Write operations lock the parent row, serialize numbering, and audit atomically. */
export async function createReportTemplate(input: unknown, grant: TemplateGrant) {
  const command = parseCommand(createTemplateSchema, input);
  const context = await templateContext(grant, "create");
  const definition = command.definition ?? blankTemplateDefinition();
  assertDefinitionSize(definition);
  assertManualInputsOwnedBy(definition, null);
  await authorizeDefinition(context, definition);
  return db.transaction(async (tx) => {
    const repo = new TemplateRepository(tx, context);
    await repo.validateArtifact(definition, command.sourceArtifactId ?? null);
    const template = await repo.insertTemplate(command.name, command.retentionDays);
    const version = await repo.insertDraft(template.id, 1, definition, command.sourceArtifactId ?? null);
    await repo.audit(template.id, "created", { versionId: version.id, versionNo: 1 });
    return { template, version: summarizeVersion(version) };
  });
}

export async function saveReportTemplateDraft(input: unknown, grant: TemplateGrant) {
  const command = parseCommand(saveTemplateDraftSchema, input);
  const context = await templateContext(grant, "edit", command.templateId);
  assertDefinitionSize(command.definition);
  assertManualInputsOwnedBy(command.definition, command.templateId);
  await authorizeDefinition(context, command.definition);
  return db.transaction(async (tx) => {
    const repo = new TemplateRepository(tx, context);
    const template = await repo.getTemplate(command.templateId, true);
    active(template);
    const latest = await repo.latest(template.id);
    expectedVersion(latest, command.expectedLatestVersionId);
    await authorizeDefinition(context, readDefinition(latest));
    await repo.validateArtifact(command.definition, command.sourceArtifactId);
    const version = await repo.insertDraft(
      template.id,
      latest.versionNo + 1,
      command.definition,
      command.sourceArtifactId
    );
    await repo.updateTemplate(template);
    await repo.audit(template.id, "draft-saved", {
      versionId: version.id,
      versionNo: version.versionNo,
      previousVersionId: latest.id,
    });
    return summarizeVersion(version);
  });
}

type PublishCommand = z.output<typeof publishTemplateSchema>;
type PublishCandidate = Awaited<ReturnType<typeof readPublishCandidate>>;

export async function publishReportTemplate(input: unknown, grant: TemplateGrant) {
  const command = parseCommand(publishTemplateSchema, input);
  const context = await templateContext(grant, "publish", command.templateId);
  if (typeof grant.validateForPublish !== "function")
    throw new TemplateError("NOT_READY", "Publishing validation is not configured");
  const validate = grant.validateForPublish;
  // External validation must run outside a write transaction. Recheck the same
  // latest version under lock afterwards; drafts are append-only via this service.
  const candidate = await readPublishCandidate(context, command);
  const verdict = await validate({
    companyId: context.companyId,
    templateId: command.templateId,
    versionId: candidate.latest.id,
    definition: structuredClone(candidate.definition),
    sourceArtifactId: candidate.latest.sourceArtifactId,
    previewRunId: candidate.proof.runId,
    artifactSha256: candidate.proof.artifactSha256,
  });
  if (verdict?.ok !== true) throw new TemplateError("NOT_READY", "Template did not pass publication validation");
  const freshContext = await templateContext(grant, "publish", command.templateId);
  if (freshContext.companyId !== context.companyId || freshContext.actorId !== context.actorId)
    throw new TemplateError("FORBIDDEN", "Template principal changed");
  return commitPublication(freshContext, command, candidate);
}

/** Read-only snapshot of the draft to publish and its preview evidence. */
function readPublishCandidate(context: TemplateContext, command: PublishCommand) {
  return db.transaction(
    async (tx) => {
      const repo = new TemplateRepository(tx, context);
      const template = await repo.getTemplate(command.templateId);
      active(template);
      const latest = await repo.latest(template.id);
      expectedVersion(latest, command.expectedLatestVersionId);
      if (latest.state !== "draft") throw new TemplateError("CONFLICT", "Only a draft can be published");
      const definition = readDefinition(latest);
      await authorizeDefinition(context, definition);
      await repo.validateArtifact(definition, latest.sourceArtifactId);
      if (templateReadinessIssues(definition).length)
        throw new TemplateError("NOT_READY", "Template has unresolved sections or bindings");
      const proofInput = {
        templateId: template.id,
        versionId: latest.id,
        previewRunId: command.previewRunId,
        acknowledgeWarnings: command.acknowledgeWarnings,
        definitionSha256: sha256(JSON.stringify(definition)),
      };
      const proof = await readPublicationEvidence(tx, context, proofInput);
      return { latest, definition, proof, proofInput };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
}

/** Re-verifies the validated candidate under lock and publishes it. */
function commitPublication(freshContext: TemplateContext, command: PublishCommand, candidate: PublishCandidate) {
  return db.transaction(async (tx) => {
    const repo = new TemplateRepository(tx, freshContext);
    const template = await repo.getTemplate(command.templateId, true);
    active(template);
    const latest = await repo.latest(template.id);
    expectedVersion(latest, candidate.latest.id);
    if (
      latest.state !== "draft" ||
      latest.sourceArtifactId !== candidate.latest.sourceArtifactId ||
      JSON.stringify(readDefinition(latest)) !== JSON.stringify(candidate.definition)
    ) {
      throw new TemplateError("CONFLICT", "Validated draft changed");
    }
    await authorizeDefinition(freshContext, candidate.definition);
    await repo.validateArtifact(candidate.definition, latest.sourceArtifactId);
    const proof = await readPublicationEvidence(tx, freshContext, candidate.proofInput, true);
    if (
      proof.artifactId !== candidate.proof.artifactId ||
      proof.artifactSha256 !== candidate.proof.artifactSha256 ||
      JSON.stringify(proof.quality) !== JSON.stringify(candidate.proof.quality)
    )
      throw new TemplateError("CONFLICT", "Publication proof changed");
    const published = await repo.publish(latest);
    await repo.updateTemplate(template);
    await repo.audit(template.id, "published", {
      versionId: published.id,
      versionNo: published.versionNo,
      previewRunId: proof.runId,
      artifactSha256: proof.artifactSha256,
      qualityVersion: proof.quality.version,
      warningCount: proof.quality.warningCount,
      acknowledgedWarnings: command.acknowledgeWarnings,
    });
    // Schedules remain pinned to their existing version.
    return summarizeVersion(published);
  });
}

export async function duplicateReportTemplate(input: unknown, grant: TemplateGrant) {
  const command = parseCommand(copyTemplateSchema, input);
  const context = await templateContext(grant, "duplicate", command.templateId);
  const destination = await templateContext(grant, "create");
  if (destination.companyId !== context.companyId || destination.actorId !== context.actorId) {
    throw new TemplateError("FORBIDDEN", "Template principal changed");
  }
  return db.transaction(async (tx) => {
    const repo = new TemplateRepository(tx, context);
    const original = await repo.getTemplate(command.templateId, true);
    const source = await repo.getVersion(original.id, command.sourceVersionId);
    const copied = readDefinition(source);
    await authorizeDefinition(context, copied);
    await repo.validateArtifact(copied, source.sourceArtifactId);
    const template = await repo.insertTemplate(command.name, command.retentionDays ?? original.retentionDays);
    // Manual-input bindings are re-pointed at the copy, which starts with no values.
    const definition = rebindManualInputs(copied, template.id);
    const version = await repo.insertDraft(template.id, 1, definition, source.sourceArtifactId);
    await repo.audit(template.id, "duplicated", {
      sourceTemplateId: original.id,
      sourceVersionId: source.id,
      versionId: version.id,
    });
    // No schedules, recipients, manual values, reports or delivery history copied.
    return { template, version: summarizeVersion(version) };
  });
}

export async function restoreReportTemplateVersion(input: unknown, grant: TemplateGrant) {
  const command = parseCommand(restoreTemplateVersionSchema, input);
  const context = await templateContext(grant, "restore", command.templateId);
  return db.transaction(async (tx) => {
    const repo = new TemplateRepository(tx, context);
    const template = await repo.getTemplate(command.templateId, true);
    active(template);
    const latest = await repo.latest(template.id);
    expectedVersion(latest, command.expectedLatestVersionId);
    await authorizeDefinition(context, readDefinition(latest));
    const source = await repo.getVersion(template.id, command.sourceVersionId);
    const definition = readDefinition(source);
    assertManualInputsOwnedBy(definition, template.id);
    await authorizeDefinition(context, definition);
    await repo.validateArtifact(definition, source.sourceArtifactId);
    const version = await repo.insertDraft(template.id, latest.versionNo + 1, definition, source.sourceArtifactId);
    await repo.updateTemplate(template);
    await repo.audit(template.id, "version-restored-as-draft", {
      sourceVersionId: source.id,
      versionId: version.id,
      versionNo: version.versionNo,
    });
    return summarizeVersion(version);
  });
}

export async function changeReportTemplateMetadata(input: unknown, grant: TemplateGrant) {
  const command = parseCommand(changeTemplateMetadataSchema, input);
  const context = await templateContext(grant, "edit", command.templateId);
  return db.transaction(async (tx) => {
    const repo = new TemplateRepository(tx, context);
    const row = await repo.getTemplate(command.templateId, true);
    active(row);
    expectedMetadata(row, command.expectedUpdatedAt);
    const changes = {
      ...(command.name !== undefined ? { name: command.name } : {}),
      ...(command.retentionDays !== undefined ? { retentionDays: command.retentionDays } : {}),
    };
    const result = await repo.updateTemplate(row, changes);
    await repo.audit(row.id, "metadata-changed", { fields: Object.keys(changes) });
    return result;
  });
}

export async function archiveReportTemplate(input: unknown, grant: TemplateGrant) {
  const command = parseCommand(archiveTemplateSchema, input);
  const context = await templateContext(grant, "archive", command.templateId);
  return db.transaction(async (tx) => {
    const repo = new TemplateRepository(tx, context);
    const row = await repo.getTemplate(command.templateId, true);
    expectedMetadata(row, command.expectedUpdatedAt);
    if (row.archived === command.archived) return row;
    const result = await repo.updateTemplate(row, { archived: command.archived });
    const disabledSchedules = command.archived ? await repo.disableSchedules(row.id) : 0;
    await repo.audit(row.id, command.archived ? "archived" : "unarchived", { disabledSchedules });
    return result;
  });
}
