import { useWorkspaceRefresh } from "@/hooks/use-workspace-refresh";
import { useLayoutEffect } from "react";
import { installErpNavigationHistory } from "@/lib/erp-navigation-history";
import { useErpScrollRestoration } from "./useErpScrollRestoration";

/**
 * Installs exact workspace history for the signed-in user and selected company.
 * The scope changes on company switch, which fences history from the previous session.
 * All authenticated shells share the tracker, including the POS terminal.
 * Scroll restoration for Back/Forward visits runs on every location change.
 */
export function useWorkspaceNavigationHistory(
  currentLocation: string,
  user: { id: string | number; role?: string | null },
  company: { id: string | number } | null | undefined
): void {
  useWorkspaceRefresh();
  const navigationScope = company ? `${user.id}:${company.id}` : null;
  const userRole = user.role;
  useLayoutEffect(() => {
    if (!navigationScope) return;
    return installErpNavigationHistory(navigationScope);
  }, [navigationScope, userRole]);
  useErpScrollRestoration(currentLocation);
}
