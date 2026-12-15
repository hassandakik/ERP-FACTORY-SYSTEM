import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";

/** The selected company, whether the viewer is in Developer mode, and whether the role is known yet. */
export function useNetProfitReportAccess() {
  const { selectedCompany } = useCompany();
  const { data: currentUser, isPending: isUserPending } = useQuery<{ role?: string; currentRole?: string; id: string }>(
    {
      queryKey: [API.auth.me.path],
    }
  );
  const isDeveloperMode = hasRolePermission(
    currentUser?.currentRole ?? selectedCompany?.role ?? currentUser?.role,
    "system.developer"
  );
  return { selectedCompany, isDeveloperMode, roleReady: !isUserPending };
}
