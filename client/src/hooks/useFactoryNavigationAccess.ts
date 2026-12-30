import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useQuery } from "@tanstack/react-query";
import type { AuthMe, FactoryMyAccess } from "@shared/apiTypes";
import { factoryPageAllowsRole, hasFactoryPageKey, resolveFactoryPage } from "@/app/factoryAccessRegistry";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { accessQueryPolicy } from "@/lib/queryPolicies";
import { API } from "@/lib/api/endpoints";

/** Match the Factory route guard when linking to or embedding another Factory page. */
export function useFactoryNavigationAccess() {
  const { selectedCompany } = useCompany();
  const authQuery = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const { data: user } = authQuery;
  const accessQuery = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    ...accessQueryPolicy,
    enabled: !!user && !!selectedCompany?.id,
  });
  const { data: access } = accessQuery;
  const ready = !!user && !!selectedCompany?.id && !!access && access.companyId === selectedCompany.id;
  const isPrivileged = hasRolePermission(user?.role, "company.privileged");
  const canOpen = (url: string): boolean => {
    if (!ready) return false;
    const page = resolveFactoryPage(url);
    if (!page || !factoryPageAllowsRole(page, user.role ?? "")) return false;
    if (page.hideKey && access.hiddenCostFields?.includes(page.hideKey)) return false;
    if (isPrivileged) return true;
    return !!access.fullAccess || hasFactoryPageKey(page, access.pageKeys ?? []);
  };
  return { ready, canOpen, access, isPrivileged, role: user?.role, accessQuery, authQuery };
}
