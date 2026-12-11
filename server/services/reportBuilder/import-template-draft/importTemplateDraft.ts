import { randomUUID } from "node:crypto";
import { db } from "../../../db";
import { reportArtifacts } from "@shared/schema";
import { z } from "zod";
import { prepareWorkbookImport } from "./excelImport";
import { parseCommand, templateContext, TemplateError, type TemplateGrant } from "../templateAccess";
import { TemplateRepository, summarizeVersion } from "../automation-grant/templateRepository";

const importCommand = z
  .object({
    name: z.string().trim().min(1).max(200),
    retentionDays: z.number().int().min(1).max(3650).default(365),
  })
  .strict();

/** Implement with durable private storage, no public URLs and no overwrite.
 * Only the sanitized layout is written. The original upload never reaches storage.
 * An object whose database transaction fails is an orphan, collected by a later
 * reconciliation job; never delete on an ambiguous transaction result.
 */
export interface PrivateTemplateLayoutStore {
  putNew(input: { companyId: number; key: string; bytes: Buffer; sha256: string; contentType: string }): Promise<void>;
}

export async function importReportTemplateDraft(
  input: unknown,
  upload: Buffer,
  grant: TemplateGrant,
  store: PrivateTemplateLayoutStore
) {
  const command = parseCommand(importCommand, input);
  const context = await templateContext(grant, "create");
  if (!store || typeof store.putNew !== "function")
    throw new TemplateError("NOT_READY", "Private layout storage not configured");
  const prepared = await prepareWorkbookImport(upload);
  const fresh = await templateContext(grant, "create");
  if (fresh.companyId !== context.companyId || fresh.actorId !== context.actorId) {
    throw new TemplateError("FORBIDDEN", "Import principal changed");
  }
  const artifactId = randomUUID();
  const key = "reports/" + context.companyId + "/templates/" + artifactId + ".xlsx";
  await store.putNew({
    companyId: context.companyId,
    key,
    bytes: Buffer.from(prepared.layoutBytes),
    sha256: prepared.sha256,
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const finalContext = await templateContext(grant, "create");
  if (finalContext.companyId !== context.companyId || finalContext.actorId !== context.actorId) {
    throw new TemplateError("FORBIDDEN", "Import principal changed");
  }
  const result = await db.transaction(async (tx) => {
    const repo = new TemplateRepository(tx, finalContext);
    // Reference created atomically with the draft; no client-supplied artifact ID,
    // storage path or file metadata is trusted.
    await tx.insert(reportArtifacts).values({
      companyId: context.companyId,
      id: artifactId,
      kind: "template",
      storageKey: key,
      filename: "template-layout.xlsx",
      sizeBytes: prepared.layoutBytes.length,
      sha256: prepared.sha256,
      createdBy: context.actorId,
    });
    const template = await repo.insertTemplate(command.name, command.retentionDays);
    const version = await repo.insertDraft(template.id, 1, prepared.definition, artifactId);
    await repo.audit(template.id, "imported-draft-created", { versionId: version.id, artifactId });
    return { template, version: summarizeVersion(version) };
  });
  // Inspection is intentionally not stored in audit rows or the layout file.
  // A future authorized review UI may persist approved metadata separately.
  return { ...result, inspection: prepared.inspection };
}
