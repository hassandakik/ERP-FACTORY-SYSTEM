/**
 * What the signed-in person may see, with their individual access overrides
 * applied (shared/userAccessOverrides.ts): the permission rows behind menus,
 * tabs and buttons, and the ERP sidebar pages.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { storage } from "../../storage";
import { FEATURE_KEYS } from "@shared/schema";
import { applyUserOverridesToErpPageKeys, mergeUserOverridesIntoRows } from "@shared/userAccessOverrides";
import { effectiveErpPageKeys } from "./erpViewerPagePolicy";
import { getApplicableUserFeatureOverrides } from "./userFeatureOverrideReader";

/** The role's permission rows with this person's overrides applied, tagged by source. */
export async function loadMyPermissionRows(companyId: number, role: string, userId: string | null | undefined) {
  const [allPermissions, overrides] = await Promise.all([
    storage.getRoleFeaturePermissions(companyId),
    getApplicableUserFeatureOverrides(companyId, role, userId),
  ]);
  const rolePermissions = allPermissions.filter((permission) => permission.role === role);
  return mergeUserOverridesIntoRows(rolePermissions, role, overrides);
}

/** ERP pages for a non-system role: saved page access, role adjustments, then individual page overrides. */
export async function loadVisibleErpPageKeys(companyId: number, role: string, userId: string): Promise<string[]> {
  const [pageKeys, overrides] = await Promise.all([
    storage.getErpUserPageAccess(companyId, userId),
    getApplicableUserFeatureOverrides(companyId, role, userId),
  ]);
  // Analytics is part of the Owner role even for existing owners whose
  // per-user page list was saved before this permission was added.
  const effectivePageKeys = effectiveErpPageKeys(role, pageKeys);
  const rolePageKeys = hasRolePermission(role, "company.owner")
    ? [...new Set([...effectivePageKeys, "analytics"])]
    : hasRolePermission(role, "restricted.erp_tester")
      ? effectivePageKeys.filter((key) => key !== "settings")
      : effectivePageKeys;
  // Individual page overrides (page_<key>) add or remove ERP pages last.
  return applyUserOverridesToErpPageKeys(role, rolePageKeys, overrides, FEATURE_KEYS);
}
