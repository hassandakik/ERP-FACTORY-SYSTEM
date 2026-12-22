/**
 * Phase 6 UI permission adapter.
 *
 * UI checks are advisory; existing API authentication and hard guards remain
 * authoritative. V2 shadow rules MUST NOT grant access or override legacy
 * restrictions. Every operation still needs its real backend boundary.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { accessQueryPolicy } from "@/lib/queryPolicies";
import type { AccessControlResource, AccessControlAction } from "@shared/accessControlV2";
import {
  isCreateOnlyFeatureAllowed,
  isCreateOnlyVerifiedCreateName,
  type CreateOnlyVerifiedCreateName,
} from "@shared/createOnlyRolePolicy";

export type LegacyPermissionRow = { featureKey: string; enabled: boolean };
export type CanReason =
  | "allowed_by_legacy"
  | "missing_company"
  | "loading"
  | "permission_unavailable"
  | "legacy_restricted"
  | "view_only"
  | "create_only_unverified"
  | "tester_settings"
  | "caller_restricted";
export interface CanResult {
  allowed: boolean;
  pending: boolean;
  reason: CanReason;
}

const MUTATING = new Set<AccessControlAction>([
  "create",
  "edit",
  "delete",
  "approve",
  "finalize",
  "void",
  "reverse",
  "import",
  "manage_settings",
  "manage_users",
  "repair",
]);
const CREATE_ONLY_DENIED = new Set<AccessControlAction>([
  "edit",
  "delete",
  "approve",
  "finalize",
  "void",
  "reverse",
  "import",
  "manage_settings",
  "manage_users",
  "repair",
]);

export function decideLegacyCan(input: {
  role: string | null | undefined;
  companyId: number | null | undefined;
  resource: AccessControlResource;
  action: AccessControlAction;
  legacyAllowed: boolean;
  featureKey?: string;
  permissions?: readonly LegacyPermissionRow[];
  permissionsReady?: boolean;
  permissionsError?: boolean;
  /** Explicitly handler-verified Create Only writes, not inferred from URLs. */
  verifiedCreateOnly?: boolean;
  /** Name of the server's handler-verified create this control submits to. */
  createOnlyCreate?: CreateOnlyVerifiedCreateName;
}): CanResult {
  const {
    role,
    companyId,
    resource,
    action,
    legacyAllowed,
    featureKey,
    permissions,
    permissionsReady,
    permissionsError,
  } = input;
  if (!Number.isSafeInteger(companyId) || !companyId || companyId <= 0 || !role) {
    return { allowed: false, pending: false, reason: "missing_company" };
  }
  if (!legacyAllowed) return { allowed: false, pending: false, reason: "caller_restricted" };
  if (hasRolePermission(role, "restricted.erp_tester") && resource.startsWith("system.")) {
    return { allowed: false, pending: false, reason: "tester_settings" };
  }
  if (hasRolePermission(role, "restricted.view_only") && MUTATING.has(action)) {
    return { allowed: false, pending: false, reason: "view_only" };
  }
  if (
    hasRolePermission(role, "restricted.create_only") &&
    (CREATE_ONLY_DENIED.has(action) ||
      (action === "create" &&
        input.verifiedCreateOnly !== true &&
        !isCreateOnlyVerifiedCreateName(input.createOnlyCreate)))
  ) {
    return { allowed: false, pending: false, reason: "create_only_unverified" };
  }
  if (hasRolePermission(role, "restricted.create_only") && resource.startsWith("system.")) {
    return { allowed: false, pending: false, reason: "create_only_unverified" };
  }

  return evaluateFeaturePermission(featureKey, role, permissionsError, permissionsReady, permissions);
}

export const PERMISSION_FALLBACK_POLL_MS = 5 * 60_000;

export function useCan(
  resource: AccessControlResource,
  action: AccessControlAction,
  options: {
    legacyAllowed: boolean;
    featureKey?: string;
    verifiedCreateOnly?: boolean;
    createOnlyCreate?: CreateOnlyVerifiedCreateName;
  }
): CanResult {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id ?? null;
  const role = selectedCompany?.role ?? null;
  const hasContext = !!companyId && !!role;
  const query = useQuery<LegacyPermissionRow[]>({
    queryKey: companyQueryKey("/api/my-permissions", companyId ?? undefined),
    ...accessQueryPolicy,
    enabled: hasContext && !!options.featureKey && !hasRolePermission(role, "system.admin"),
    refetchOnWindowFocus: true,
    // Permission edits reach open tabs through the realtime "admin" topic and
    // through permission-denial revalidation (lib/permissionRevalidation.ts).
    // This poll is only the fallback for a tab whose realtime socket is down;
    // the server enforces every permission regardless of what the UI shows.
    refetchInterval: hasContext && !!options.featureKey ? PERMISSION_FALLBACK_POLL_MS : false,
  });
  return useMemo(
    () =>
      decideLegacyCan({
        role,
        companyId,
        resource,
        action,
        legacyAllowed: options.legacyAllowed,
        featureKey: options.featureKey,
        verifiedCreateOnly: options.verifiedCreateOnly,
        createOnlyCreate: options.createOnlyCreate,
        permissions: query.data,
        permissionsReady: query.isSuccess,
        permissionsError: query.isError,
      }),
    [
      role,
      companyId,
      resource,
      action,
      options.legacyAllowed,
      options.featureKey,
      options.verifiedCreateOnly,
      options.createOnlyCreate,
      query.data,
      query.isSuccess,
      query.isError,
    ]
  );
}

/** Short, accessible feedback for disabled operations. */
export function canDenialMessage(reason: CanReason): string {
  switch (reason) {
    case "loading":
      return "Checking your access permissions.";
    case "permission_unavailable":
      return "Permissions could not be verified. Refresh or contact an administrator.";
    case "view_only":
      return "View Only users cannot change business records.";
    case "create_only_unverified":
      return "Create Only users can add approved new records, but cannot change, delete, approve or import records.";
    case "tester_settings":
      return "ERP Tester cannot manage settings.";
    case "legacy_restricted":
      return "Your company role does not allow this action.";
    case "missing_company":
      return "Select an authorized company to continue.";
    case "caller_restricted":
      return "This operation is restricted for your current account.";
    default:
      return "";
  }
}

function evaluateFeaturePermission(
  featureKey: string | undefined,
  role: string,
  permissionsError: boolean | undefined,
  permissionsReady: boolean | undefined,
  permissions: readonly LegacyPermissionRow[] | undefined
): CanResult {
  if (featureKey && !hasRolePermission(role, "system.admin")) {
    if (permissionsError) return { allowed: false, pending: false, reason: "permission_unavailable" };
    if (!permissionsReady || !permissions) return { allowed: false, pending: true, reason: "loading" };
    const stored = permissions.find((item) => item.featureKey === featureKey)?.enabled;
    const allowed = hasRolePermission(role, "restricted.create_only")
      ? isCreateOnlyFeatureAllowed(featureKey, stored)
      : hasRolePermission(role, "company.normal_user")
        ? stored === true
        : stored !== false;
    if (!allowed) return { allowed: false, pending: false, reason: "legacy_restricted" };
  }
  return { allowed: true, pending: false, reason: "allowed_by_legacy" };
}
