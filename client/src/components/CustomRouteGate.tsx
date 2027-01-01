import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { ReadOnlyRoleRouteGate } from "./ReadOnlyRoleRouteGate";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Redirect, useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import type { ErpFeatureAccess } from "@/app/erpAccess";
import { isHiddenPage } from "@shared/hiddenPages";
import { customRouteAllowed } from "@shared/customRoutePages";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

export function CustomRouteGate({ role, children }: { role?: string | null; children: ReactNode }) {
  // Custom types can only be assigned to Normal Users. Other roles retain
  // their existing route behavior, including on a company switch.
  if (!hasRolePermission(role, "company.normal_user")) return <>{children}</>;
  return <NormalUserRouteGate>{children}</NormalUserRouteGate>;
}

function NormalUserRouteGate({ children }: { children: ReactNode }) {
  const { t } = useModuleTranslation(shellCatalog);
  const { selectedCompany } = useCompany();
  const [location] = useLocation();
  const query = useQuery<ErpFeatureAccess>({
    ...erpPageAccessQueryOptions(selectedCompany?.id, true),
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  if (query.isError) {
    return (
      <section role="alert" className="p-4">
        {t("shell.unableVerifyPage")}{" "}
        <Button variant="outline" onClick={() => void query.refetch()}>
          {t("shell.retry")}
        </Button>
      </section>
    );
  }
  if (!query.data)
    return (
      <p role="status" className="p-4">
        {t("shell.checkingPageAccess")}
      </p>
    );
  if (!customRouteAllowed(query.data.customRoutePaths, location)) {
    return (
      <section role="alert" className="p-4">
        {t("shell.userTypeDoesNot")}
      </section>
    );
  }
  return <>{children}</>;
}

export function WorkspacePermissionRouteGate({ role, children }: { role?: string | null; children: ReactNode }) {
  return (
    <HiddenPageGate>
      <CustomRouteGate role={role}>
        <ReadOnlyRoleRouteGate role={role}>{children}</ReadOnlyRoleRouteGate>
      </CustomRouteGate>
    </HiddenPageGate>
  );
}

/** Old links to a page hidden for everyone lead to the workspace's first page. */
function HiddenPageGate({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  if (!isHiddenPage(location)) return <>{children}</>;
  return <Redirect replace to={location.startsWith("/properties/") ? "/properties/dashboard" : "/tracking"} />;
}
