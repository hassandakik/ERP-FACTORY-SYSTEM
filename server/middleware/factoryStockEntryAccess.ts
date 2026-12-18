// Extracted from ./factoryBackendAccessBoundary.ts to keep that module under the source-size cap.
/** Factory API requirement rules: ordered first half, preserving first-match order. */
import type { Request } from "express";
import { hasPrefix, requirement } from "./factoryBackendAccessBoundaryRules";

export function pressingAccess(req: Request, path: string) {
  // Pressing operators may create/print pressing batches and perform the
  // stock-entry workflow, but must not inherit access to scan history,
  // ground/daily scans, or production target administration.
  if (
    hasPrefix(path, "/pressing") ||
    path === "/stock-entry" ||
    path === "/finalize" ||
    path === "/bales/create-batch"
  ) {
    return requirement("factory/stock-entry", ["hide_tab_stockentry_entry"]);
  }
  return scanAccess(path) ?? targetAccess(req, path);
}
function scanAccess(path: string) {
  if (
    hasPrefix(path, "/daily-bale-scans") ||
    hasPrefix(path, "/ground-scan") ||
    hasPrefix(path, "/ground-scan-items") ||
    hasPrefix(path, "/bales/stock-entry-history")
  ) {
    return requirement("factory/stock-entry", [
      hasPrefix(path, "/daily-bale-scans")
        ? "hide_tab_stockentry_daily_scan"
        : hasPrefix(path, "/ground-scan")
          ? "hide_tab_stockentry_ground_scan"
          : "hide_tab_stockentry_history",
    ]);
  }
  return null;
}
function targetAccess(req: Request, path: string) {
  if (
    hasPrefix(path, "/production-planner") ||
    hasPrefix(path, "/production-position-planner") ||
    hasPrefix(path, "/production-positions") ||
    path === "/stock-entry/production-session" ||
    path === "/stock-entry/end-production" ||
    trackingProduction(req, path)
  ) {
    return requirement("factory/stock-entry", ["hide_tab_stockentry_production_targets"]);
  }
  return null;
}

function trackingProduction(req: Request, path: string) {
  return (
    (path === "/staff-tracking" || path === "/staff-tracking/bulk") &&
    String(req.query.page || req.body?.page || "") === "production"
  );
}
