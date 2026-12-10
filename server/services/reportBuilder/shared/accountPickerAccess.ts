import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import { assertIndependentReportTransaction } from "../source-engine/sourceEngine";
import { TemplateError } from "../templateAccess";
import type { ReportAccountIdentity, ReportAccountKind } from "@shared/reportBuilder/dataSources";

export type GroupAction = "list" | "read" | "create" | "edit" | "archive";
export interface AccountPickerGrant {
  actorId: string;
  canBrowseCompany(companyId: number): Promise<boolean>;
  canBrowseKind(companyId: number, kind: ReportAccountKind): Promise<boolean>;
  canReadAccount(account: ReportAccountIdentity): Promise<boolean>;
  canManageGroup(action: GroupAction, ownerCompanyId: number, groupId?: string): Promise<boolean>;
}
export interface AccountPickerContext {
  ownerCompanyId: number;
  actorId: string;
  allowed: ReadonlySet<number>;
  grant: AccountPickerGrant;
}

export function accountPickerContext(grant: AccountPickerGrant): AccountPickerContext {
  assertIndependentReportTransaction();
  const scope = getDatabaseScopeRuntimeContext();
  if (
    !scope ||
    scope.kind !== "tenant" ||
    !grant ||
    typeof grant.actorId !== "string" ||
    !grant.actorId.trim() ||
    grant.actorId.length > 255
  )
    throw new TemplateError("FORBIDDEN", "Account picker permission denied");
  return {
    ownerCompanyId: scope.companyId,
    actorId: grant.actorId,
    allowed: new Set([
      scope.companyId,
      ...(scope.scopeMode === "authorized-companies" ? scope.authorizedCompanyIds : []),
    ]),
    grant,
  };
}
export async function requireBrowse(
  context: AccountPickerContext,
  companyId: number,
  kind: ReportAccountKind
): Promise<void> {
  if (
    !context.allowed.has(companyId) ||
    typeof context.grant.canBrowseCompany !== "function" ||
    (await context.grant.canBrowseCompany(companyId)) !== true ||
    typeof context.grant.canBrowseKind !== "function" ||
    (await context.grant.canBrowseKind(companyId, kind)) !== true
  ) {
    throw new TemplateError("FORBIDDEN", "Account source permission denied");
  }
}
export async function requireAccounts(
  context: AccountPickerContext,
  members: readonly ReportAccountIdentity[]
): Promise<void> {
  const scopes = new Set<string>();
  for (const account of members) {
    const key = account.companyId + ":" + account.accountKind;
    if (!scopes.has(key)) {
      await requireBrowse(context, account.companyId, account.accountKind);
      scopes.add(key);
    }
    if (
      typeof context.grant.canReadAccount !== "function" ||
      (await context.grant.canReadAccount({ ...account })) !== true
    )
      throw new TemplateError("FORBIDDEN", "Account selection permission denied");
  }
}
export async function requireGroup(context: AccountPickerContext, action: GroupAction, id?: string): Promise<void> {
  if (
    typeof context.grant.canManageGroup !== "function" ||
    (await context.grant.canManageGroup(action, context.ownerCompanyId, id)) !== true
  ) {
    throw new TemplateError("FORBIDDEN", "Account group permission denied");
  }
}
