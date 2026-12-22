import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { ReadOnlyRoleRouteGate } from "./ReadOnlyRoleRouteGate";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import type { ErpFeatureAccess } from "@/app/erpAccess";
import { customRouteAllowed } from "@shared/customRoutePages";
import { Button } from "@/components/ui/button";

export function CustomRouteGate({ role, children }: { role?: string | null; children: ReactNode }) {
  // Custom types can only be assigned to Normal Users. Other roles retain
  // their existing route behavior, including on a company switch.
  if (!hasRolePermission(role, "company.normal_user")) return <>{children}</>;
  return <NormalUserRouteGate>{children}</NormalUserRouteGate>;
}

function NormalUserRouteGate({ children }: { children: ReactNode }) {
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
        Unable to verify page access.{" "}
        <Button variant="outline" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </section>
    );
  }
  if (!query.data)
    return (
      <p role="status" className="p-4">
        Checking page access…
      </p>
    );
  if (!customRouteAllowed(query.data.customRoutePaths, location)) {
    return (
      <section role="alert" className="p-4">
        Your user type does not allow this page. Select an allowed page or contact your administrator.
      </section>
    );
  }
  return <>{children}</>;
}

export function WorkspacePermissionRouteGate({ role, children }: { role?: string | null; children: ReactNode }) {
  return (
    <CustomRouteGate role={role}>
      <ReadOnlyRoleRouteGate role={role}>{children}</ReadOnlyRoleRouteGate>
    </CustomRouteGate>
  );
}
