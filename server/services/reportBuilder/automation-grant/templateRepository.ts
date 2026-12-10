import { and, desc, eq, gt, lt } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import {
  reportTemplates,
  reportTemplateVersions,
  reportArtifacts,
  reportAuditEvents,
  reportSchedules,
} from "@shared/schema";
import {
  TEMPLATE_LIMITS,
  templateDefinitionSchema,
  type TemplateDefinition,
} from "@shared/reportBuilder/templateDefinition";
import { TemplateError, type TemplateContext } from "../templateAccess";

export type TemplateRow = typeof reportTemplates.$inferSelect;
export type VersionRow = typeof reportTemplateVersions.$inferSelect;
export type VersionSummary = Omit<VersionRow, "definition" | "sourceArtifactId">;
export const summarizeVersion = ({
  definition: _definition,
  sourceArtifactId: _artifact,
  ...summary
}: VersionRow): VersionSummary => summary;

export function readDefinition(version: VersionRow): TemplateDefinition {
  const parsed = templateDefinitionSchema.safeParse(version.definition);
  if (!parsed.success || version.definitionVersion !== parsed.data.version) {
    throw new TemplateError("NOT_READY", "Unsupported stored template definition");
  }
  return parsed.data;
}

export function assertDefinitionSize(definition: TemplateDefinition): void {
  if (Buffer.byteLength(JSON.stringify(definition), "utf8") > TEMPLATE_LIMITS.bytes) {
    throw new TemplateError("LIMIT", "Template definition exceeds size limit");
  }
}

export class TemplateRepository {
  constructor(
    private readonly tx: DatabaseOrTransaction,
    private readonly context: TemplateContext
  ) {}
  private get companyId() {
    return this.context.companyId;
  }

  async getTemplate(id: string, lock = false): Promise<TemplateRow> {
    const query = this.tx
      .select()
      .from(reportTemplates)
      .where(and(eq(reportTemplates.companyId, this.companyId), eq(reportTemplates.id, id)))
      .limit(1);
    const [row] = await (lock ? query.for("update") : query);
    if (!row) throw new TemplateError("NOT_FOUND", "Template unavailable");
    return row;
  }

  async getVersion(templateId: string, id: string): Promise<VersionRow> {
    const [row] = await this.tx
      .select()
      .from(reportTemplateVersions)
      .where(
        and(
          eq(reportTemplateVersions.companyId, this.companyId),
          eq(reportTemplateVersions.templateId, templateId),
          eq(reportTemplateVersions.id, id)
        )
      )
      .limit(1);
    if (!row) throw new TemplateError("NOT_FOUND", "Template version unavailable");
    return row;
  }

  async latest(templateId: string): Promise<VersionRow> {
    const [row] = await this.tx
      .select()
      .from(reportTemplateVersions)
      .where(
        and(eq(reportTemplateVersions.companyId, this.companyId), eq(reportTemplateVersions.templateId, templateId))
      )
      .orderBy(desc(reportTemplateVersions.versionNo))
      .limit(1);
    if (!row) throw new TemplateError("NOT_FOUND", "Template version unavailable");
    return row;
  }

  async list(archived: boolean, limit: number, after?: string): Promise<TemplateRow[]> {
    return this.tx
      .select()
      .from(reportTemplates)
      .where(
        and(
          eq(reportTemplates.companyId, this.companyId),
          eq(reportTemplates.archived, archived),
          after ? gt(reportTemplates.id, after) : undefined
        )
      )
      .orderBy(reportTemplates.id)
      .limit(limit);
  }

  async history(templateId: string, limit: number, before?: number): Promise<VersionSummary[]> {
    return this.tx
      .select({
        companyId: reportTemplateVersions.companyId,
        id: reportTemplateVersions.id,
        templateId: reportTemplateVersions.templateId,
        versionNo: reportTemplateVersions.versionNo,
        state: reportTemplateVersions.state,
        definitionVersion: reportTemplateVersions.definitionVersion,
        createdBy: reportTemplateVersions.createdBy,
        createdAt: reportTemplateVersions.createdAt,
        publishedAt: reportTemplateVersions.publishedAt,
      })
      .from(reportTemplateVersions)
      .where(
        and(
          eq(reportTemplateVersions.companyId, this.companyId),
          eq(reportTemplateVersions.templateId, templateId),
          before === undefined ? undefined : lt(reportTemplateVersions.versionNo, before)
        )
      )
      .orderBy(desc(reportTemplateVersions.versionNo))
      .limit(limit);
  }

  async validateArtifact(definition: TemplateDefinition, artifactId: string | null): Promise<void> {
    if ((definition.origin === "imported") !== (artifactId !== null)) {
      throw new TemplateError("INVALID_REQUEST", "Imported templates require a private source artifact");
    }
    if (!artifactId) return;
    if (
      typeof this.context.grant.canUseArtifact !== "function" ||
      (await this.context.grant.canUseArtifact(this.companyId, artifactId)) !== true
    ) {
      throw new TemplateError("FORBIDDEN", "Template artifact permission denied");
    }
    const [artifact] = await this.tx
      .select({
        kind: reportArtifacts.kind,
        deletedAt: reportArtifacts.deletedAt,
        expiresAt: reportArtifacts.expiresAt,
      })
      .from(reportArtifacts)
      .where(and(eq(reportArtifacts.companyId, this.companyId), eq(reportArtifacts.id, artifactId)))
      .limit(1);
    if (
      !artifact ||
      artifact.kind !== "template" ||
      artifact.deletedAt ||
      (artifact.expiresAt && artifact.expiresAt.getTime() <= Date.now())
    ) {
      throw new TemplateError("NOT_READY", "Private template artifact unavailable");
    }
  }

  async insertTemplate(name: string, retentionDays: number): Promise<TemplateRow> {
    const [row] = await this.tx
      .insert(reportTemplates)
      .values({
        companyId: this.companyId,
        name,
        retentionDays,
        createdBy: this.context.actorId,
      })
      .returning();
    return row;
  }

  async insertDraft(
    templateId: string,
    versionNo: number,
    definition: TemplateDefinition,
    sourceArtifactId: string | null
  ): Promise<VersionRow> {
    assertDefinitionSize(definition);
    if (versionNo > TEMPLATE_LIMITS.versions) throw new TemplateError("LIMIT", "Template version limit reached");
    const [row] = await this.tx
      .insert(reportTemplateVersions)
      .values({
        companyId: this.companyId,
        templateId,
        versionNo,
        definitionVersion: definition.version,
        definition,
        sourceArtifactId,
        createdBy: this.context.actorId,
        state: "draft",
      })
      .returning();
    return row;
  }

  async publish(version: VersionRow): Promise<VersionRow> {
    const [row] = await this.tx
      .update(reportTemplateVersions)
      .set({ state: "published", publishedAt: new Date() })
      .where(
        and(
          eq(reportTemplateVersions.companyId, this.companyId),
          eq(reportTemplateVersions.templateId, version.templateId),
          eq(reportTemplateVersions.id, version.id),
          eq(reportTemplateVersions.state, "draft")
        )
      )
      .returning();
    if (!row) throw new TemplateError("CONFLICT", "Draft changed before publishing");
    return row;
  }

  async updateTemplate(
    row: TemplateRow,
    changes: { name?: string; retentionDays?: number; archived?: boolean } = {}
  ): Promise<TemplateRow> {
    const updatedAt = new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1));
    const [updated] = await this.tx
      .update(reportTemplates)
      .set({ ...changes, updatedAt })
      .where(and(eq(reportTemplates.companyId, this.companyId), eq(reportTemplates.id, row.id)))
      .returning();
    return updated;
  }

  async disableSchedules(templateId: string): Promise<number> {
    const rows = await this.tx
      .update(reportSchedules)
      .set({ enabled: false, nextRunAt: null, updatedAt: new Date() })
      .where(
        and(
          eq(reportSchedules.companyId, this.companyId),
          eq(reportSchedules.templateId, templateId),
          eq(reportSchedules.enabled, true)
        )
      )
      .returning({ id: reportSchedules.id });
    return rows.length;
  }

  async audit(templateId: string, action: string, metadata: Record<string, unknown> = {}): Promise<void> {
    await this.tx.insert(reportAuditEvents).values({
      companyId: this.companyId,
      entityType: "report-template",
      entityId: templateId,
      action,
      actorId: this.context.actorId,
      metadata,
    });
  }
}
