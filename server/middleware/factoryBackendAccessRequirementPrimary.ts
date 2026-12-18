// Extracted from ./factoryBackendAccessBoundary.ts to keep that module under the source-size cap.
/** Factory API requirement rules: ordered first half, preserving first-match order. */
import type { Request } from "express";
import {
  anyOf,
  hasPrefix,
  isWrite,
  requirement,
  type FactoryApiAccessRequirement,
} from "./factoryBackendAccessBoundaryRules";
import {
  PAYROLL_WORKERS,
  PAYROLL_EMPLOYEES,
  WORKERS_PAYROLL,
  WORKERS_REPORT,
  EMPLOYEES_PAYROLL,
  EMPLOYEES_ATTENDANCE,
  EMPLOYEES_ADVANCES,
  EMPLOYEES_BONUSES,
  attendanceRequirement,
} from "./factoryBackendAccessRequirementHelpers";

import { walletAndLayoutAccess, costCenterAccess, accountingAccess } from "./factoryFinanceAccess";
export function resolvePrimaryRequirement(req: Request, path: string): FactoryApiAccessRequirement | null {
  return (
    pressingAccess(req, path) ??
    attendanceAccess(req, path) ??
    dispatchMessageAccess(req, path) ??
    operationalAccess(path) ??
    importAndRepairAccess(path) ??
    payrollAccess(path) ??
    workerAndShippingAccess(req, path) ??
    financeAndSettingsAccess(req, path)
  );
}
function financeAndSettingsAccess(req: Request, path: string) {
  return (
    walletAndLayoutAccess(req, path) ??
    settingsAccess(req, path) ??
    productAccess(req, path) ??
    productionReportAccess(req, path) ??
    costCenterAccess(req, path) ??
    accountingAccess(path)
  );
}
function attendanceAccess(req: Request, path: string): FactoryApiAccessRequirement | null {
  // Attendance is an active-company exception in factoryRoutes.ts. Keep its
  // authorization tied to the Attendance tabs rather than the admin Settings page.
  if (isAttendanceRequest(req, path)) {
    // The monthly Workers Report offers an attendance editor. Permit its
    // existing report-tab permission as an alternative for the same bulk save.
    // Existing-record and historical-date Admin approval rules still apply.
    if (req.method === "POST" && path === "/attendance/bulk") {
      return anyOf(attendanceRequirement(), requirement("factory/payroll-hub", [PAYROLL_WORKERS, WORKERS_REPORT]));
    }
    return attendanceRequirement();
  }
  return null;
}
function dispatchMessageAccess(req: Request, path: string): FactoryApiAccessRequirement | null {
  if (path === "/send-weekly-report-whatsapp") {
    return requirement("factory/production-report");
  }

  if (path === "/send-mix-batch-image-whatsapp") {
    const destination = String(req.body?.destination || req.body?.recipient || "");
    if (destination === "attendance") return attendanceRequirement();
    if (destination === "production") {
      return requirement("factory/stock-entry", ["hide_tab_stockentry_production_targets"]);
    }
    return requirement("factory/raw-materials");
  }
  return null;
}
function operationalAccess(path: string): FactoryApiAccessRequirement | null {
  if (hasPrefix(path, "/master-bales")) {
    return requirement("factory/bales-hub");
  }

  // Agent Ledger reads and pins accounts in the pinned Factory company.
  if (hasPrefix(path, "/agents")) {
    return requirement("factory/agents");
  }

  // Additional high-risk operational utilities inherit the page that exposes them.
  if (hasPrefix(path, "/status-builder") || hasPrefix(path, "/weekly-report-wa-settings")) {
    return requirement("factory/production-report");
  }
  if (hasPrefix(path, "/production-summary")) {
    return requirement("factory/intelligence/production-hub", ["hide_tab_production_intel_summary"]);
  }
  if (hasPrefix(path, "/container-tracking")) {
    return requirement("factory/intelligence/production-hub", ["hide_tab_production_intel_container_tracking"]);
  }
  if (hasPrefix(path, "/ais")) {
    return anyOf(
      requirement("factory/containers-hub"),
      requirement("factory/intelligence/production-hub", ["hide_tab_production_intel_container_tracking"])
    );
  }
  return null;
}
function importAndRepairAccess(path: string): FactoryApiAccessRequirement | null {
  if (
    hasPrefix(path, "/bale-products/arabic-import") ||
    hasPrefix(path, "/french-catalog/import") ||
    path === "/bale-products/import-excel"
  ) {
    return requirement("factory/bales-hub", ["hide_tab_bales_products"]);
  }
  if (hasPrefix(path, "/bale-import-batches")) {
    return requirement("factory/import", ["hide_tab_import_bales"]);
  }
  if (path === "/containers/import-excel") {
    return requirement("factory/containers-hub");
  }
  if (path === "/sheets/import") {
    return requirement("factory/sheets-sacks", ["hide_tab_sheets_stock"]);
  }
  if (path === "/repair-perkg-prices") {
    return requirement("factory/settings");
  }
  if (path === "/repair-orphaned-vouchers") {
    return requirement("factory/payroll-hub", [PAYROLL_WORKERS, WORKERS_PAYROLL, "hide_tab_payroll_records"]);
  }
  if (hasPrefix(path, "/suppliers/fx-diagnostic")) {
    return requirement("factory/parties", ["hide_tab_parties_suppliers"]);
  }
  return null;
}
function payrollAccess(path: string): FactoryApiAccessRequirement | null {
  // Employee sub-tabs are separate API families rather than /employees children.
  if (hasPrefix(path, "/employee-payroll-preview")) {
    return requirement("factory/payroll-hub", [PAYROLL_EMPLOYEES, EMPLOYEES_PAYROLL]);
  }
  if (hasPrefix(path, "/employee-attendance")) {
    return requirement("factory/payroll-hub", [PAYROLL_EMPLOYEES, EMPLOYEES_ATTENDANCE]);
  }
  if (hasPrefix(path, "/employee-advances") || hasPrefix(path, "/employee-advance-repayments")) {
    return requirement("factory/payroll-hub", [PAYROLL_EMPLOYEES, EMPLOYEES_ADVANCES]);
  }
  if (hasPrefix(path, "/employee-bonuses")) {
    return requirement("factory/payroll-hub", [PAYROLL_EMPLOYEES, EMPLOYEES_BONUSES]);
  }
  if (hasPrefix(path, "/worker-bonuses")) {
    return requirement("factory/payroll-hub", [PAYROLL_WORKERS, "hide_tab_workers_bonuses"]);
  }
  return null;
}
function workerAndShippingAccess(req: Request, path: string): FactoryApiAccessRequirement | null {
  // Worker categories/pickers are intentionally shared by Stock Entry,
  // Production Targets and Worker management. Requiring only one parent page
  // would incorrectly break the other two permitted surfaces.
  if (hasPrefix(path, "/worker-categories")) {
    if (isWrite(req)) {
      return anyOf(
        requirement("factory/stock-entry", ["hide_tab_stockentry_production_targets"]),
        requirement("factory/payroll-hub", [PAYROLL_WORKERS, "hide_tab_workers_categories"])
      );
    }
    return anyOf(
      requirement("factory/stock-entry", ["hide_tab_stockentry_entry"]),
      requirement("factory/stock-entry", ["hide_tab_stockentry_production_targets"]),
      requirement("factory/payroll-hub", [PAYROLL_WORKERS, "hide_tab_workers_categories"])
    );
  }

  if (
    hasPrefix(path, "/invoice-container-tracking") ||
    hasPrefix(path, "/shipping-container-rows") ||
    hasPrefix(path, "/shipping-invoice-docs")
  ) {
    return requirement("factory/production-report", ["hide_tab_overview_shipping"]);
  }
  return null;
}
function settingsAccess(req: Request, path: string): FactoryApiAccessRequirement | null {
  // Admin/configuration mutation surfaces. Operational reads of label assets,
  // customer logos and common Factory settings remain available to the pages
  // that render/print them; changing configuration requires Settings access.
  if (
    [
      "/admin-verify",
      "/import-company-data",
      "/export-company-data",
      "/bilingual-snapshots/backfill",
      "/bilingual-snapshots/diagnose",
    ].includes(path) ||
    hasPrefix(path, "/users") ||
    hasPrefix(path, "/admin") ||
    // The reviewed bale/mix re-cost (preview and Owner apply, wave 11) is a cost
    // repair like /repair-perkg-prices; the retired /bales/backfill-costs (410)
    // now falls to the Bales parent below.
    hasPrefix(path, "/bale-cost") ||
    (["/settings", "/label-design-colors", "/label-banners", "/customer-logos"].some((prefix) =>
      hasPrefix(path, prefix)
    ) &&
      isWrite(req)) ||
    (/^\/customers\/\d+\/logos(?:\/|$)/.test(path) && isWrite(req))
  ) {
    return requirement("factory/settings");
  }
  return null;
}
function productAccess(req: Request, path: string): FactoryApiAccessRequirement | null {
  // MHD product aliases are display-only; reads are available only to Factory
  // users authorized on at least one product-bearing page. Writes require Settings.
  if (path === "/mhd-view") {
    if (isWrite(req)) return requirement("factory/intelligence/mhd-view");
    return anyOf(
      requirement("factory/stock-allocation-v5"),
      requirement("factory/bales-hub"),
      requirement("factory/location-inventory"),
      requirement("factory/stock-query"),
      requirement("factory/price-list"),
      requirement("factory/monthly-production-matrix"),
      requirement("factory/stock-bale-list"),
      requirement("factory/bale-tracking"),
      requirement("factory/invoicing"),
      requirement("factory/settings"),
      requirement("factory/intelligence/mhd-view")
    );
  }

  // Monthly Production Matrix reads and shared company row-order updates are
  // owned by the dedicated Inventory page, never by general Settings.
  if (hasPrefix(path, "/monthly-production-matrix")) {
    return requirement("factory/monthly-production-matrix");
  }
  return null;
}
function productionReportAccess(req: Request, path: string): FactoryApiAccessRequirement | null {
  // Production report detail APIs, including the legacy fallback behind the
  // pre-router SQL accelerator. The shared production-value endpoint is used by
  // multiple Overview surfaces, so bind explicit view requests to their owning
  // tab/page instead of letting a hidden tab reuse another view's request.
  if (hasPrefix(path, "/production-value-report")) {
    const view = String(req.query.view || "");
    if (view === "production") {
      return requirement("factory/production-report", ["hide_tab_overview_production"]);
    }
    if (view === "production-comparison") {
      return anyOf(
        requirement("factory/production-report", ["hide_tab_overview_comparison"]),
        requirement("factory/production-comparison")
      );
    }
    return requirement("factory/production-report");
  }
  if (hasPrefix(path, "/bale-ledger") || hasPrefix(path, "/daily-report") || hasPrefix(path, "/weekly-report")) {
    return requirement("factory/production-report");
  }
  return null;
}
function isAttendanceRequest(req: Request, path: string) {
  return (
    hasPrefix(path, "/attendance") ||
    ((path === "/staff-tracking" || path === "/staff-tracking/bulk") &&
      String(req.query.page || req.body?.page || "") === "attendance") ||
    (hasPrefix(path, "/settings") && String(req.query.scope || "") === "attendance")
  );
}

function pressingAccess(req: Request, path: string) {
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
  if (
    hasPrefix(path, "/production-planner") ||
    hasPrefix(path, "/production-position-planner") ||
    hasPrefix(path, "/production-positions") ||
    path === "/stock-entry/production-session" ||
    path === "/stock-entry/end-production" ||
    ((path === "/staff-tracking" || path === "/staff-tracking/bulk") &&
      String(req.query.page || req.body?.page || "") === "production")
  ) {
    return requirement("factory/stock-entry", ["hide_tab_stockentry_production_targets"]);
  }
  return null;
}
