import { and, desc, eq } from "drizzle-orm";
import { db } from "../../db";
import { reportTemplates, reportManualInputHistory, reportAuditEvents } from "@shared/schema";
import type { z } from "zod";
import { appendManualInputSchema } from "@shared/reportBuilder/manualInputs";
import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { parseCommand, templateContext, TemplateError, type TemplateGrant } from "./templateAccess";
import { TemplateRepository, readDefinition } from "./automation-grant/templateRepository";
export interface ManualInputGrant extends TemplateGrant {
  canWriteManualInput(companyId: number, templateId: string, key: string): Promise<boolean>;
}
type AppendManualInput = z.output<typeof appendManualInputSchema>;
/** The key must be declared by the latest template with the same kind, currency and unit. */
function assertDeclaredManualInput(
  definition: TemplateDefinition,
  templateId: string,
  command: Pick<AppendManualInput, "key" | "value">
): void {
  const matches = definition.bindings.flatMap((b) =>
    b.source === "manual-inputs" && b.manualInputs?.templateId === templateId
      ? b.manualInputs.entries.filter((e) => e.key === command.key)
      : []
  );
  if (
    !matches.length ||
    matches.some(
      (e) =>
        e.kind !== command.value.kind ||
        (e.kind === "money" && (command.value.kind !== "money" || e.currency !== command.value.currency)) ||
        (e.kind === "quantity" && (command.value.kind !== "quantity" || e.unit !== command.value.unit))
    )
  )
    throw new TemplateError("NOT_READY", "Manual input key or unit is not declared in latest template");
}
export async function appendReportManualInput(input: unknown, grant: ManualInputGrant) {
  const command = parseCommand(appendManualInputSchema, input);
  const context = await templateContext(grant, "edit", command.templateId);
  const companyId = context.companyId;
  if (
    typeof grant.canWriteManualInput !== "function" ||
    (await grant.canWriteManualInput(companyId, command.templateId, command.key)) !== true
  )
    throw new TemplateError("FORBIDDEN", "Manual input permission denied");
  return db.transaction(async (tx) => {
    const [template] = await tx
      .select()
      .from(reportTemplates)
      .where(and(eq(reportTemplates.companyId, companyId), eq(reportTemplates.id, command.templateId)))
      .limit(1)
      .for("update");
    if (!template) throw new TemplateError("NOT_FOUND", "Manual input template unavailable");
    if (template.archived) throw new TemplateError("ARCHIVED", "Archived template cannot receive inputs");
    const repo = new TemplateRepository(tx, context);
    assertDeclaredManualInput(readDefinition(await repo.latest(template.id)), template.id, command);
    const [previous] = await tx
      .select({ revision: reportManualInputHistory.revision })
      .from(reportManualInputHistory)
      .where(
        and(
          eq(reportManualInputHistory.companyId, companyId),
          eq(reportManualInputHistory.templateId, template.id),
          eq(reportManualInputHistory.inputKey, command.key)
        )
      )
      .orderBy(desc(reportManualInputHistory.revision))
      .limit(1);
    if ((previous?.revision ?? 0) !== command.expectedRevision)
      throw new TemplateError("CONFLICT", "Manual input revision changed");
    const [row] = await tx
      .insert(reportManualInputHistory)
      .values({
        companyId,
        templateId: template.id,
        inputKey: command.key,
        revision: command.expectedRevision + 1,
        value: command.value,
        currency: command.value.kind === "money" ? command.value.currency : null,
        effectiveAt: new Date(command.effectiveDate + "T00:00:00Z"),
        expiresAt: command.expiresDate ? new Date(command.expiresDate + "T00:00:00Z") : null,
        reason: command.reason,
        createdBy: context.actorId,
      })
      .returning();
    if (!row) throw new TemplateError("CONFLICT", "Manual input append failed");
    await tx.insert(reportAuditEvents).values({
      companyId,
      entityType: "report-manual-input",
      entityId: row.id,
      action: "revision-created",
      actorId: context.actorId,
      metadata: { templateId: template.id, inputKey: command.key, revision: row.revision },
    });
    return row;
  });
}
