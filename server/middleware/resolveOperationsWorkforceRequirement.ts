// Extracted from ./factoryBackendAccessRequirementSecondary.ts
import type { Request } from "express";
import { anyOf, hasPrefix, requirement, type FactoryApiAccessRequirement } from "./factoryBackendAccessBoundaryRules";
import {
  PAYROLL_WORKERS,
  WORKERS_PAYROLL,
  workerRequirement,
  employeeRequirement,
  attendanceRequirement,
  importRequirement,
  invoicingRequirement,
} from "./factoryBackendAccessRequirementHelpers";

export function resolveOperationsWorkforceRequirement(
  req: Request,
  path: string
): FactoryApiAccessRequirement | null | undefined {
  // Import page.
  if (hasPrefix(path, "/import")) return importRequirement(path);

  // Customer price lists inherit the Customers parent and the profile Price List tab.
  const resolveCustomerPriceListsAccessResult = resolveCustomerPriceListsAccess(path);
  if (resolveCustomerPriceListsAccessResult !== undefined) return resolveCustomerPriceListsAccessResult;

  // Admin/Developer finalized customer-loading returns belong to the Others hub.
  // The route itself additionally gates both reads and writes to Admin/Developer.
  if (hasPrefix(path, "/finalized-sale-returns")) {
    return requirement("factory/production-report");
  }

  // Saved loading-agent names are owned by Invoicing > Invoices.
  // Without an explicit owner the fail-closed Factory middleware denies this API.
  const resolveLoadingAgentsAccessResult = resolveLoadingAgentsAccess(path);
  if (resolveLoadingAgentsAccessResult !== undefined) return resolveLoadingAgentsAccessResult;

  // Production target/default/link/planner controls.
  if (
    isProductionPath(path) ||
    ((path === "/staff-tracking" || path === "/staff-tracking/bulk") &&
      String(req.query.page || req.body?.page || "") === "production") ||
    path === "/stock-entry/production-session" ||
    path === "/stock-entry/end-production"
  ) {
    return requirement("factory/stock-entry", ["hide_tab_stockentry_production_targets"]);
  }

  // Stock Entry operational child tabs.
  // Physical pressing tracking is a separate tab from stock entry pressing/finalization.
  const resolvePressingMachinesAccessResult = resolvePressingMachinesAccess(path);
  if (resolvePressingMachinesAccessResult !== undefined) return resolvePressingMachinesAccessResult;
  const resolveStockEntryAccessResult = resolveStockEntryAccess(path);
  if (resolveStockEntryAccessResult !== undefined) return resolveStockEntryAccessResult;

  // Raw-material reads, adjustments, offload/recalc detail/actions inherit Raw Materials.
  if (hasPrefix(path, "/raw-stock")) {
    return requirement("factory/raw-materials");
  }

  // Generic staff-tracking requests still require one of the two owning tabs;
  // malformed requests then continue to the route's normal 400 validation.
  if (hasPrefix(path, "/staff-tracking")) {
    return anyOf(
      requirement("factory/stock-entry", ["hide_tab_stockentry_production_targets"]),
      attendanceRequirement()
    );
  }

  // Worker/employee/payroll families.
  return employeeAccess(path, req);
}

function employeeAccess(path: string, req: Request) {
  if (hasPrefix(path, "/employees")) return employeeRequirement(path);
  if (req.method === "GET" && path === "/workers" && String(req.query.profile || "") === "picker") {
    return anyOf(
      requirement("factory/stock-entry", ["hide_tab_stockentry_entry"]),
      requirement("factory/stock-entry", ["hide_tab_stockentry_production_targets"]),
      requirement("factory/stock-entry", ["hide_tab_stockentry_history"]),
      requirement("factory/payroll-hub", [PAYROLL_WORKERS])
    );
  }
  if (hasPrefix(path, "/workers")) return workerRequirement(req, path);
  if (hasPrefix(path, "/payroll") || hasPrefix(path, "/payrolls") || hasPrefix(path, "/cash-accounts")) {
    return requirement("factory/payroll-hub", [PAYROLL_WORKERS, WORKERS_PAYROLL, "hide_tab_payroll_records"]);
  }
  return undefined;
}

function resolveCustomerPriceListsAccess(path: string) {
  if (hasPrefix(path, "/customer-price-lists")) {
    return requirement("factory/parties", ["hide_tab_parties_customers", "hide_tab_customer_pricelist"]);
  }

  // Stock Allocation V2/V3/V5 actions and detail APIs all inherit the Stock Allocation page.
  if (
    hasPrefix(path, "/stock-allocation") ||
    hasPrefix(path, "/v2/stock-allocation") ||
    hasPrefix(path, "/v3") ||
    hasPrefix(path, "/v5")
  ) {
    return requirement("factory/stock-allocation-v5");
  }

  // Automatic Priority Printing & Loading. The company switch is a Factory
  // Settings control; the print preflight is shared by every page that prints
  // or reprints physical factory bale labels.
  if (path === "/automatic-priority-mode" || path === "/non-bale-priority-items") {
    return requirement("factory/settings");
  }
  if (
    path === "/customer-orders/loading-list/automatic-print-preflight-batch" ||
    path === "/customer-orders/loading-list/automatic-print-preflight"
  ) {
    return anyOf(
      requirement("factory/bales-hub"),
      requirement("factory/bale-relabeling"),
      requirement("factory/location-inventory"),
      requirement("factory/stock-entry"),
      requirement("factory/invoicing", ["hide_invoicing_loadings_tab"])
    );
  }
}

function resolveStockEntryAccess(path: string) {
  if (
    hasPrefix(path, "/stock-entry") ||
    hasPrefix(path, "/pressing") ||
    hasPrefix(path, "/pressing-batches") ||
    path === "/finalize" ||
    path === "/bales/create-batch" ||
    path === "/bales/import" ||
    path === "/bales/import-excel" ||
    path === "/bales/validate-import" ||
    path === "/bales/reimport"
  ) {
    return requirement("factory/stock-entry", ["hide_tab_stockentry_entry"]);
  }
}

function resolveLoadingAgentsAccess(path: string) {
  if (hasPrefix(path, "/loading-agents")) {
    return requirement("factory/invoicing", ["hide_invoicing_invoices_tab"]);
  }

  // Invoicing and loading families.
  if (
    hasPrefix(path, "/customer-proformas") ||
    hasPrefix(path, "/customer-proforma-lines") ||
    hasPrefix(path, "/customer-orders") ||
    hasPrefix(path, "/customer-orders-loading") ||
    hasPrefix(path, "/invoice-loading-sessions") ||
    hasPrefix(path, "/invoices") ||
    hasPrefix(path, "/sales")
  ) {
    return invoicingRequirement(path);
  }
}

function isProductionPath(path: string) {
  return (
    hasPrefix(path, "/production-planner") ||
    hasPrefix(path, "/production-target-bonuses") ||
    hasPrefix(path, "/production-position-planner") ||
    hasPrefix(path, "/production-positions") ||
    hasPrefix(path, "/staff-tracking/production-target-defaults") ||
    hasPrefix(path, "/staff-tracking/production-worker-links") ||
    hasPrefix(path, "/staff-tracking/production-bonuses")
  );
}

function resolvePressingMachinesAccess(path: string) {
  if (hasPrefix(path, "/pressing-machines")) {
    return requirement("factory/stock-entry", ["hide_tab_stockentry_pressing_machines"]);
  }
  if (hasPrefix(path, "/daily-bale-scans")) {
    return requirement("factory/stock-entry", ["hide_tab_stockentry_daily_scan"]);
  }
  if (hasPrefix(path, "/ground-scan") || hasPrefix(path, "/ground-scan-items")) {
    return requirement("factory/stock-entry", ["hide_tab_stockentry_ground_scan"]);
  }
  if (hasPrefix(path, "/bales/stock-entry-history")) {
    return requirement("factory/stock-entry", ["hide_tab_stockentry_history"]);
  }
}
