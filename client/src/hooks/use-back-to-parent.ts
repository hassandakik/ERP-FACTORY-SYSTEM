import { useLocation } from "wouter";
import { getParentRoute } from "@/lib/parent-routes";
import { requestWorkspaceBack } from "@/lib/erp-navigation-history";

/** Authenticated workspaces stop at the first visit. Standalone surfaces
 * without a history tracker can still supply a deterministic parent. */
export function useBackToParent(parent?: string | null): () => void {
  const [location, navigate] = useLocation();
  return () => {
    if (requestWorkspaceBack()) return;
    const target = parent ?? getParentRoute(location);
    if (target) navigate(target);
  };
}
