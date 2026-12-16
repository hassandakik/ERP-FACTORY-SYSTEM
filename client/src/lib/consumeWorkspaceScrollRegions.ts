// Extracted from ./erp-navigation-history.ts
import type { ScrollRegionSnapshot } from "./workspace-scroll-snapshot";

let pendingRegions: ScrollRegionSnapshot[] | null = null;

export function setPendingRegions(regions: ScrollRegionSnapshot[] | null) {
  pendingRegions = regions;
}

/** One-shot nested scroll snapshot for the destination history entry. */
export function consumeWorkspaceScrollRegions(): ScrollRegionSnapshot[] | null {
  const value = pendingRegions;
  pendingRegions = null;
  return value;
}
