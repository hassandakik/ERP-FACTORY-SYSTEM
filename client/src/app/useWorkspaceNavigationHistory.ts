import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useLayoutEffect } from "react";
import { installErpNavigationHistory } from "@/lib/erp-navigation-history";
import { useErpScrollRestoration } from "./useErpScrollRestoration";

/**
 * Installs exact workspace history for the signed-in user and selected company.
 * The scope changes on company switch, which fences history from the previous session.
 * POS users never get workspace history: their shell owns its own routes.
 * Scroll restoration for Back/Forward visits runs on every location change.
 */
export function useWorkspaceNavigationHistory(
  currentLocation: string,
  user: { id: string | number; role?: string | null },
  company: { id: string | number } | null | undefined
): void {
  const navigationScope = company ? `${user.id}:${company.id}` : null;
  const userRole = user.role;
  useLayoutEffect(() => {
    if (!navigationScope || hasRolePermission(userRole, "pos.terminal")) return;
    return installErpNavigationHistory(navigationScope);
  }, [navigationScope, userRole]);
  useErpScrollRestoration(currentLocation);
}
