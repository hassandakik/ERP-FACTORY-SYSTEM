import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useEffect } from "react";
import { OFFLINE_POS_CASH_ENABLED } from "@/lib/featureFlags";
import { Redirect, useLocation, useSearch } from "wouter";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { PosRoutes } from "./PosRoutes";
import { ErpRoutes } from "./ErpRoutes";
import type { AuthMe } from "@shared/apiTypes";

const RetailDashboard = lazy(() => import("@/pages/retail/RetailDashboard"));
const RetailSackProfitability = lazy(() => import("@/pages/retail/RetailSackProfitability"));
const RetailInventory = lazy(() => import("@/pages/retail/RetailInventory"));
const RetailPOS = lazy(() => import("@/pages/pos/RetailPOS"));
const RetailStockCount = lazy(() => import("@/pages/retail/RetailStockCount"));
const RetailSalesHistory = lazy(() => import("@/pages/retail/RetailSalesHistory"));

interface RouterProps {
  user: AuthMe;
  posImportEnabled?: boolean;
}

/**
 * Top-level route dispatcher.
 *
 * - Handles the legacy /pos → / redirect for POS users.
 * - Delegates to PosRoutes for user.role === "POS".
 * - Hosts only the retail modules that genuinely differ from normal ERP.
 * - Delegates dashboard, accounts, vouchers, daybook, parties and all other ERP pages to ErpRoutes.
 */
export function Router({ user, posImportEnabled }: RouterProps) {
  const isPOS = hasRolePermission(user?.role, "pos.terminal");
  const [location, navigate] = useLocation();
  const search = useSearch();

  useEffect(() => {
    if (isPOS && !OFFLINE_POS_CASH_ENABLED && window.location.pathname === "/pos") {
      navigate("/", { replace: true });
    }
  }, [isPOS, navigate]);

  if (isPOS) {
    return <PosRoutes user={user} posImportEnabled={posImportEnabled} />;
  }

  return <RetailRoutes location={location} search={search} user={user} />;
}

function RetailRoutes({ location, search, user }: { location: string; search: string; user: AuthMe }) {
  if (location === "/retail/pos") {
    return <RetailPOS />;
  }

  // Retired intake/stock-operations bookmarks cannot open manual stock writes.
  if (location === "/retail/quick-add" || location === "/retail/stock") {
    return <Redirect replace to="/retail/inventory" />;
  }

  if (location === "/retail/stock-count") {
    return <RetailStockCount />;
  }

  if (location === "/retail/history") {
    return <RetailSalesHistory />;
  }

  if (isSackReport(location, search)) {
    return <RetailSackProfitability basePath={location} />;
  }

  if (location === "/retail/reports") {
    return <RetailDashboard />;
  }

  if (location === "/retail" || location === "/retail/inventory" || location.startsWith("/retail/products/")) {
    return <RetailInventory />;
  }

  return <ErpRoutes user={user} />;
}

function isSackReport(location: string, search: string) {
  return (
    ["/retail/inventory", "/retail/reports"].includes(location) &&
    new URLSearchParams(search).get("sackReport") === "profitability"
  );
}
