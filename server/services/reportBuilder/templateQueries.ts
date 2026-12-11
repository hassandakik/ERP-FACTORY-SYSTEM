import { db } from "../../db";
import {
  templateListSchema,
  versionListSchema,
  readTemplateVersionSchema,
} from "@shared/reportBuilder/templateCommands";
import { authorizeDefinition, parseCommand, templateContext, type TemplateGrant } from "./templateAccess";
import { TemplateRepository, readDefinition, summarizeVersion } from "./automation-grant/templateRepository";
import { templateReadinessIssues } from "./financial-amounts/templateValidation";

/** List permission grants owner-company template metadata, never definitions or data. */
export async function listReportTemplates(input: unknown, grant: TemplateGrant) {
  const command = parseCommand(templateListSchema, input);
  const context = await templateContext(grant, "list");
  return db.transaction(
    async (tx) => {
      const repo = new TemplateRepository(tx, context);
      const rows = await repo.list(command.archived, command.limit + 1, command.after);
      const items = rows.slice(0, command.limit);
      return { items, next: rows.length > command.limit ? items[items.length - 1].id : null };
    },
    { accessMode: "read only" }
  );
}

export async function listReportTemplateVersions(input: unknown, grant: TemplateGrant) {
  const command = parseCommand(versionListSchema, input);
  const context = await templateContext(grant, "read", command.templateId);
  return db.transaction(
    async (tx) => {
      const repo = new TemplateRepository(tx, context);
      const template = await repo.getTemplate(command.templateId);
      const rows = await repo.history(template.id, command.limit + 1, command.beforeVersion);
      const items = rows.slice(0, command.limit);
      return { template, items, next: rows.length > command.limit ? items[items.length - 1].versionNo : null };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
}

export async function readReportTemplateVersion(input: unknown, grant: TemplateGrant) {
  const command = parseCommand(readTemplateVersionSchema, input);
  const context = await templateContext(grant, "read", command.templateId);
  return db.transaction(
    async (tx) => {
      const repo = new TemplateRepository(tx, context);
      const template = await repo.getTemplate(command.templateId);
      const version = await repo.getVersion(template.id, command.versionId);
      const definition = readDefinition(version);
      await authorizeDefinition(context, definition);
      await repo.validateArtifact(definition, version.sourceArtifactId);
      return {
        template,
        version: summarizeVersion(version),
        definition,
        sourceArtifactId: version.sourceArtifactId,
        readinessIssues: templateReadinessIssues(definition),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
}
