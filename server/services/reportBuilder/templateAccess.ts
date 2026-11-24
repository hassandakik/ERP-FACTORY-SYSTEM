import type { z } from "zod";
import { getDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { assertIndependentReportTransaction } from "./sourceEngine";
import type { TemplateBinding, TemplateDefinition } from "@shared/reportBuilder/templateDefinition";

export class TemplateError extends Error {
  constructor(
    readonly code: "INVALID_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "ARCHIVED" | "NOT_READY" | "LIMIT",
    message: string
  ) {
    super(message);
    this.name = "TemplateError";
  }
}
export type TemplateAction = "list" | "read" | "create" | "edit" | "publish" | "archive" | "duplicate" | "restore";
export interface TemplateGrant {
  // Constructed by trusted server code, never from client JSON. Future Phase 22
  // binds the authenticated actor, effective roles, company and field restrictions.
  actorId: string;
  canManage(action: TemplateAction, companyId: number, templateId?: string): Promise<boolean>;
  canUseArtifact(companyId: number, artifactId: string): Promise<boolean>;
  // Authorize the saved selection AND its period policy (not a fabricated date).
  // Runtime source grants still apply separately at each actual capture.
  canBindSource(companyId: number, binding: TemplateBinding): Promise<boolean>;
  // Required future validation integration; absent means publishing is disabled.
  validateForPublish?(input: {
    companyId: number;
    templateId: string;
    versionId: string;
    definition: TemplateDefinition;
    sourceArtifactId: string | null;
    previewRunId: string;
    artifactSha256: string;
  }): Promise<{ ok: boolean }>;
}
export interface TemplateContext {
  companyId: number;
  actorId: string;
  grant: TemplateGrant;
}

export function parseCommand<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new TemplateError("INVALID_REQUEST", "Invalid template command");
  return parsed.data;
}

export async function templateContext(
  grant: TemplateGrant,
  action: TemplateAction,
  templateId?: string
): Promise<TemplateContext> {
  assertIndependentReportTransaction();
  const scope = getDatabaseScopeRuntimeContext();
  if (
    !scope ||
    scope.kind !== "tenant" ||
    !grant ||
    typeof grant.actorId !== "string" ||
    !grant.actorId.trim() ||
    grant.actorId.length > 255 ||
    typeof grant.canManage !== "function" ||
    (await grant.canManage(action, scope.companyId, templateId)) !== true
  ) {
    throw new TemplateError("FORBIDDEN", "Template permission denied");
  }
  return { companyId: scope.companyId, actorId: grant.actorId, grant };
}

export async function authorizeDefinition(context: TemplateContext, definition: TemplateDefinition): Promise<void> {
  const scope = getDatabaseScopeRuntimeContext();
  if (!scope || scope.kind !== "tenant" || scope.companyId !== context.companyId) {
    throw new TemplateError("FORBIDDEN", "Template tenant scope changed");
  }
  const allowed = new Set([
    scope.companyId,
    ...(scope.scopeMode === "authorized-companies" ? scope.authorizedCompanyIds : []),
  ]);
  for (const binding of definition.bindings) {
    if (
      binding.source === "manual-inputs" &&
      (binding.companyIds.length !== 1 || binding.companyIds[0] !== context.companyId)
    )
      throw new TemplateError("FORBIDDEN", "Manual inputs require owning tenant");
    for (const companyId of binding.companyIds) {
      if (
        !allowed.has(companyId) ||
        typeof context.grant.canBindSource !== "function" ||
        (await context.grant.canBindSource(companyId, structuredClone(binding))) !== true
      ) {
        throw new TemplateError("FORBIDDEN", "Template source permission denied");
      }
    }
  }
}
