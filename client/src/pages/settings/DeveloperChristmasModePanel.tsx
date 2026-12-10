import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useQuery } from "@tanstack/react-query";
import { ChristmasModeSettingsCard } from "@/pages/settings/ChristmasModeSettingsCard";
import { API } from "@/lib/api/endpoints";

/**
 * Factory Intelligence has a separate Settings screen from ERP / Properties.
 * Reuse the same Developer-only control while keeping other roles' pages clean.
 * API permissions are checked independently by the server.
 */
export function DeveloperChristmasModePanel() {
  const { data: user } = useQuery<{ role?: string }>({
    queryKey: [API.auth.me.path],
  });
  if (!hasRolePermission(user?.role, "system.developer")) return null;
  return <ChristmasModeSettingsCard />;
}
