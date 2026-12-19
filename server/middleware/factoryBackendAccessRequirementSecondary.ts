// Extracted from ./factoryBackendAccessBoundary.ts to keep that module under the source-size cap.
/** Factory API requirement rules: ordered second half, preserving first-match order. */
import type { Request } from "express";
import {
  anyOf,
  hasPrefix,
  isWrite,
  requirement,
  type FactoryApiAccessRequirement,
} from "./factoryBackendAccessBoundaryRules";
import { PAYROLL_WORKERS, WORKERS_PAYROLL } from "./factoryBackendAccessRequirementHelpers";
import { resolveOperationsWorkforceRequirement } from "./resolveOperationsWorkforceRequirement";
import { resolveCanonicalPageRequirement } from "./resolveCanonicalPageRequirement";

export function resolveSecondaryRequirement(req: Request, path: string): FactoryApiAccessRequirement | null {
  const operationsWorkforceRequirement = resolveOperationsWorkforceRequirement(req, path);
  if (operationsWorkforceRequirement !== undefined) return operationsWorkforceRequirement;
  const canonicalPageRequirement = resolveCanonicalPageRequirement(req, path);
  if (canonicalPageRequirement !== undefined) return canonicalPageRequirement;

  // Scheduled Containers is shown in both Invoicing > Invoices and the
  // Production Report shipping section. Own its CRUD API under either visible
  // page/tab, rather than rejecting it as an unmapped Factory action.
  // Keep this narrower than the general shipping routes below.
  if (hasPrefix(path, "/scheduled-containers")) {
    return anyOf(
      requirement("factory/invoicing", ["hide_invoicing_invoices_tab"]),
      requirement("factory/production-report", ["hide_tab_overview_shipping"])
    );
  }

  const resolveShippingAvailabilityAccessResult = resolveShippingAvailabilityAccess(path, req);
  if (resolveShippingAvailabilityAccessResult !== undefined) return resolveShippingAvailabilityAccessResult;

  if (hasPrefix(path, "/customers")) {
    if (isWrite(req)) {
      return requirement("factory/parties", ["hide_tab_parties_customers"]);
    }
    return anyOf(
      requirement("factory/parties", ["hide_tab_parties_customers"]),
      requirement("factory/invoicing"),
      requirement("factory/stock-entry"),
      requirement("factory/pos")
    );
  }

  if (hasPrefix(path, "/contacts")) {
    return requirement("factory/contacts");
  }
  const resolveTransportersAccessResult = resolveTransportersAccess(path);
  if (resolveTransportersAccessResult !== undefined) return resolveTransportersAccessResult;
  if (hasPrefix(path, "/sheets")) {
    return anyOf(
      requirement("factory/sheets-sacks", ["hide_tab_sheets_stock"]),
      requirement("factory/production-report", ["hide_tab_overview_sheets"])
    );
  }

  if (hasPrefix(path, "/mix-batches") || hasPrefix(path, "/mix-batches-by-date") || hasPrefix(path, "/fx-rates")) {
    return anyOf(
      requirement("factory/raw-materials"),
      requirement("factory/production-report"),
      requirement("factory/intelligence/production-hub")
    );
  }

  // Dedicated stock lookup belongs to POS, not the legacy Overview alias.
  if (hasPrefix(path, "/pos/ref-sacs")) return requirement("factory/pos");

  if (hasPrefix(path, "/pos")) {
    // Factory POS owns its API. Overview keeps the access it had while POS was its alias.
    return anyOf(requirement("factory/pos"), requirement("factory/production-report"));
  }

  if (hasPrefix(path, "/monthly-salary-summary")) {
    return requirement("factory/payroll-hub", [PAYROLL_WORKERS, WORKERS_PAYROLL]);
  }

  return wasteDispatchAccess(path);
}

function wasteDispatchAccess(path: string) {
  if (hasPrefix(path, "/waste-dispatch")) {
    return requirement("factory/waste-dispatch");
  }

  if (hasPrefix(path, "/rental")) {
    if (
      hasPrefix(path, "/rental/payments") ||
      hasPrefix(path, "/rental/cash-accounts") ||
      hasPrefix(path, "/rental/auto-transfer-config") ||
      hasPrefix(path, "/rental/reconciliation")
    ) {
      return anyOf(requirement("factory/rental/shops"), requirement("factory/rental/payments"));
    }
    return anyOf(requirement("factory/rental/shops"), requirement("factory/rental/warehouses"));
  }

  if (hasPrefix(path, "/uploads/workers")) {
    return requirement("factory/payroll-hub");
  }
  if (hasPrefix(path, "/uploads/bale-photos")) {
    return requirement("factory/bales-hub");
  }
  if (hasPrefix(path, "/uploads")) {
    return anyOf(
      requirement("factory/containers-hub"),
      requirement("factory/bales-hub"),
      requirement("factory/payroll-hub")
    );
  }
  return null;
}

function resolveTransportersAccess(path: string) {
  if (hasPrefix(path, "/transporters") || hasPrefix(path, "/transporter-accounts")) {
    return requirement("factory/transporters");
  }

  if (hasPrefix(path, "/dispatch-reports")) {
    return requirement("factory/dispatch-batches", ["hide_tab_dispatch_reports"]);
  }
  if (
    hasPrefix(path, "/dispatch-batches") ||
    hasPrefix(path, "/dispatch-truck-rides") ||
    hasPrefix(path, "/dispatch-bale-scans") ||
    hasPrefix(path, "/bale-search")
  ) {
    return requirement("factory/dispatch-batches", ["hide_tab_dispatch_batches"]);
  }

  if (hasPrefix(path, "/sheets-sacks")) {
    if (hasPrefix(path, "/sheets-sacks/log")) {
      return requirement("factory/sheets-sacks", ["hide_tab_sheets_movements"]);
    }
    return requirement("factory/sheets-sacks", ["hide_tab_sheets_stock"]);
  }
}

function resolveShippingAvailabilityAccess(path: string, req: Request) {
  if (
    hasPrefix(path, "/shipping-availability") ||
    hasPrefix(path, "/shipping-containers") ||
    hasPrefix(path, "/shipping-container-docs")
  ) {
    return requirement("factory/production-report", ["hide_tab_overview_shipping"]);
  }

  if (hasPrefix(path, "/suppliers")) {
    if (/\/broker-visual-statement(?:\/|$)/.test(path)) {
      return requirement("factory/broker-visual-statement");
    }
    if (isWrite(req)) {
      return requirement("factory/parties", ["hide_tab_parties_suppliers"]);
    }
    return anyOf(
      requirement("factory/parties", ["hide_tab_parties_suppliers"]),
      requirement("factory/raw-materials"),
      requirement("factory/containers-hub"),
      requirement("factory/intelligence/supplier-hub"),
      requirement("factory/intelligence/financial-hub"),
      requirement("factory/intelligence/dashboard"),
      requirement("factory/production-report")
    );
  }
  if (
    hasPrefix(path, "/supplier-categories") ||
    hasPrefix(path, "/supplier-payments") ||
    hasPrefix(path, "/supplier-fx-transfers")
  ) {
    return requirement("factory/parties", ["hide_tab_parties_suppliers"]);
  }
}
