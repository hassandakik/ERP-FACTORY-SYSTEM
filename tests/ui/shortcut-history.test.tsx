import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useLocation } from "wouter";
import { installErpNavigationHistory } from "@/lib/erp-navigation-history";
import { ErpRoutes } from "@/routes/ErpRoutes";

vi.mock("@/routes/useErpRouteGuards", () => ({
  useErpRouteGuards: () => ({
    effectiveRole: "Developer",
    canAccess: () => true,
    canAccessAny: () => true,
    roleAllowed: () => true,
    G: () => null,
    R: () => null,
  }),
}));

// Mount the real route declarations, stopping before a destination fetches data.
function Shortcut({ path }: { path: string }) {
  const [location] = useLocation();
  return location === path ? <ErpRoutes user={{ role: "Developer" }} /> : null;
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

it.each([
  ["/location-inventory", "/inventory?tab=by-location"],
  ["/stock-items", "/stock?tab=items"],
  ["/stock-otw", "/inventory?tab=on-the-way"],
  ["/sold-containers", "/containers"],
  ["/suppliers", "/parties?tab=suppliers"],
  ["/customers", "/parties?tab=customers"],
  ["/stock-query", "/stock?tab=query"],
  ["/offload-item-search", "/stock?tab=offload"],
  ["/stock-transfers", "/sales-tools?tab=transfers"],
  ["/pos-daybook", "/sales-tools?tab=daybook"],
  ["/pos-price-list", "/sales-tools?tab=pricelist"],
  ["/price-list", "/sales-tools?tab=pricelist"],
  ["/factory-production", "/factory/raw-stock"],
  ["/bales", "/factory/raw-stock"],
  ["/production-bales", "/factory/stock-entry"],
  ["/bale-products", "/factory/bale-products"],
  ["/sp/migration", "/sp/setup"],
  ["/sp/gc-migration", "/sp/setup"],
])("replaces %s with %s without losing the original Back target", (path, destination) => {
  const origin = "/help-training?section=stock#guide";
  window.history.replaceState(null, "", origin);
  const uninstall = installErpNavigationHistory("test:company");
  try {
    window.history.pushState(null, "", path);
    const length = window.history.length;
    render(<Shortcut path={path} />);
    expect(window.location.pathname + window.location.search).toBe(destination);
    expect(window.history.length).toBe(length);
    expect(window.history.state).toMatchObject({ __erpNavigation: { from: origin, depth: 1 } });
  } finally {
    uninstall();
  }
});
