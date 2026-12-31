import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useQuery } from "@tanstack/react-query";
import { useAppMode } from "@/contexts/AppModeContext";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";

const ACCOUNT_MANAGERS = ["Admin", "Owner", "Developer"];

/** What the signed-in user may open in Settings, for the active company and app. */
export function useSettingsAccess() {
  const selectedCompany = useCompany()?.selectedCompany ?? null;
  const appMode = useAppMode();
  const { data: currentUser } = useQuery<{ role?: string; currentRole?: string; id: string }>({
    queryKey: [API.auth.me.path],
  });

  const canManageCompanyTimezone = ACCOUNT_MANAGERS.includes(currentUser?.role ?? "");
  const effectiveRole = currentUser?.currentRole ?? selectedCompany?.role ?? currentUser?.role ?? "";
  return {
    selectedCompany,
    appMode,
    effectiveRole,
    userLoaded: Boolean(currentUser),
    showSupplierTrackingDefaults: appMode === "erp" && selectedCompany?.companyType !== "supplier_partner",
    canManageCompanyTimezone,
    isDeveloperMode: hasRolePermission(effectiveRole, "system.developer"),
    canAccessSystemTools: hasRolePermission(effectiveRole, "system.admin"),
    canAccessAdminSections: canManageCompanyTimezone && ACCOUNT_MANAGERS.includes(effectiveRole),
  };
}

export type SettingsAccess = ReturnType<typeof useSettingsAccess>;

/** Match the existing terminal-management card's full Factory administrator scope. */
export function canOpenFactoryAttendanceSettings(access: SettingsAccess) {
  const company = access.selectedCompany;
  return (
    access.appMode === "factory" &&
    access.canAccessAdminSections &&
    company != null &&
    ["factory", "factory_v2"].includes(company.companyType) &&
    hasRolePermission(company.role, "company.privileged") &&
    company.assignedLocationId == null
  );
}
