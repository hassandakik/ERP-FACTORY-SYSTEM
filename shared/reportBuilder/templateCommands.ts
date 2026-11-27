import { z } from "zod";
import { templateDefinitionSchema } from "./templateDefinition";

const uuid = z.string().uuid();
const name = z.string().trim().min(1).max(200);
const retention = z.number().int().min(1).max(3650);
const timestamp = z.string().datetime({ offset: true });

export const createTemplateSchema = z
  .object({
    name,
    retentionDays: retention.default(365),
    definition: templateDefinitionSchema.optional(),
    sourceArtifactId: uuid.optional(),
  })
  .strict();

export const saveTemplateDraftSchema = z
  .object({
    templateId: uuid,
    expectedLatestVersionId: uuid,
    definition: templateDefinitionSchema,
    sourceArtifactId: uuid.nullable(),
  })
  .strict();

export const publishTemplateSchema = z
  .object({
    templateId: uuid,
    expectedLatestVersionId: uuid,
    previewRunId: uuid,
    acknowledgeWarnings: z.boolean().default(false),
  })
  .strict();

export const copyTemplateSchema = z
  .object({
    templateId: uuid,
    sourceVersionId: uuid,
    name,
    retentionDays: retention.optional(),
  })
  .strict();

export const restoreTemplateVersionSchema = z
  .object({
    templateId: uuid,
    sourceVersionId: uuid,
    expectedLatestVersionId: uuid,
  })
  .strict();

export const changeTemplateMetadataSchema = z
  .object({
    templateId: uuid,
    expectedUpdatedAt: timestamp,
    name: name.optional(),
    retentionDays: retention.optional(),
  })
  .strict()
  .refine((input) => input.name !== undefined || input.retentionDays !== undefined, "No metadata change");

export const archiveTemplateSchema = z
  .object({
    templateId: uuid,
    expectedUpdatedAt: timestamp,
    archived: z.boolean(),
  })
  .strict();

export const templateListSchema = z
  .object({
    archived: z.boolean().default(false),
    after: uuid.optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();

export const versionListSchema = z
  .object({
    templateId: uuid,
    beforeVersion: z.number().int().positive().optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();

export const readTemplateVersionSchema = z.object({ templateId: uuid, versionId: uuid }).strict();
