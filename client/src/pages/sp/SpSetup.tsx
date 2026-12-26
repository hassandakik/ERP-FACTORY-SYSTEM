import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { PageHeader } from "@/components/PageHeader";
import { useQuery } from "@tanstack/react-query";
import { Redirect } from "wouter";
import { getQueryFn } from "@/lib/queryClient";
import SpSetupPanel from "@/pages/sp/SpSetupPanel";
import type { AuthMe } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { spCatalog } from "@/i18n/catalog/sp";

export default function SpSetup() {
  const { t } = useModuleTranslation(spCatalog);
  const { data: user, isLoading } = useQuery<AuthMe>({
    queryKey: [API.auth.me.path],
    queryFn: getQueryFn({ on401: "returnNull" }),
    staleTime: 30 * 60 * 1000,
  });

  if (isLoading) return null;
  const role = user?.currentRole ?? user?.role;
  const canSetup = hasRolePermission(role, "system.admin");

  if (!canSetup) return <Redirect replace to="/sp/reports" />;

  return (
    <div className="space-y-4" data-testid="sp-administration-hub">
      <PageHeader title={t("sp.supplierPartnerSetup")} subtitle={t("sp.configureAndRepairSupplier")} />

      <SpSetupPanel />
    </div>
  );
}
