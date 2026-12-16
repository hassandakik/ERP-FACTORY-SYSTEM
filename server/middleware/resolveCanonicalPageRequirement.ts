// Extracted from ./factoryBackendAccessRequirementSecondary.ts
import type { Request } from "express";
import {
  anyOf,
  hasPrefix,
  isWrite,
  requirement,
  type FactoryApiAccessRequirement,
} from "./factoryBackendAccessBoundaryRules";
import { PAYROLL_WORKERS, WORKERS_ADVANCES } from "./factoryBackendAccessRequirementHelpers";

export function resolveCanonicalPageRequirement(
  req: Request,
  path: string
): FactoryApiAccessRequirement | null | undefined {
  const resolveAdvancesAccessResult = resolveAdvancesAccess(path);
  if (resolveAdvancesAccessResult !== undefined) return resolveAdvancesAccessResult;
  const resolveProfitabilityAccessResult = resolveProfitabilityAccess(path);
  if (resolveProfitabilityAccessResult !== undefined) return resolveProfitabilityAccessResult;
  if (hasPrefix(path, "/location-inventory/ref-sacs")) return requirement("factory/location-inventory");
  if (hasPrefix(path, "/location-inventory")) {
    if (isWrite(req)) return requirement("factory/location-inventory");
    // Factory POS reads the selling location's stock to build its product picker.
    return anyOf(requirement("factory/location-inventory"), requirement("factory/pos"));
  }
  const resolveBaleStockListAccessResult = resolveBaleStockListAccess(path);
  if (resolveBaleStockListAccessResult !== undefined) return resolveBaleStockListAccessResult;
  const resolveBalePhotosAccessResult = resolveBalePhotosAccess(path, req);
  if (resolveBalePhotosAccessResult !== undefined) return resolveBalePhotosAccessResult;

  if (
    /^\/containers\/\d+\/(?:reverse-offload|post-offload-charges|confirm-duty)(?:\/|$)/.test(path) ||
    hasPrefix(path, "/container-commissions")
  ) {
    return requirement("factory/raw-materials");
  }
  if (hasPrefix(path, "/containers") || hasPrefix(path, "/container-doc-types") || hasPrefix(path, "/freight")) {
    if (isWrite(req)) return requirement("factory/containers-hub");
    return anyOf(
      requirement("factory/containers-hub"),
      requirement("factory/raw-materials"),
      requirement("factory/production-report"),
      requirement("factory/intelligence/dashboard"),
      requirement("factory/intelligence/financial-hub")
    );
  }
  return undefined;
}

function resolveAdvancesAccess(path: string) {
  if (
    hasPrefix(path, "/advances") ||
    hasPrefix(path, "/advance-repayments") ||
    hasPrefix(path, "/worker-deductions") ||
    hasPrefix(path, "/cash-account-balance")
  ) {
    return requirement("factory/payroll-hub", [PAYROLL_WORKERS, WORKERS_ADVANCES]);
  }

  // ── Canonical page ownership fallback ────────────────────────────────────
  // The cases above handle sensitive child tabs first. These family mappings
  // close the remaining page-level bypasses so a hidden Factory page cannot be
  // reached by calling its API directly.

  if (hasPrefix(path, "/alerts")) {
    return requirement("factory/intelligence/alerts");
  }
  if (hasPrefix(path, "/analytics")) {
    return requirement("factory/analytics");
  }
  if (path === "/dashboard" || hasPrefix(path, "/dashboard-kpis")) {
    return requirement("factory/intelligence/dashboard");
  }
  if (hasPrefix(path, "/kpis")) {
    return requirement("factory/intelligence/kpis");
  }
}

function resolveProfitabilityAccess(path: string) {
  if (hasPrefix(path, "/profitability") || hasPrefix(path, "/cashflow")) {
    return requirement("factory/intelligence/financial-hub");
  }
  if (hasPrefix(path, "/reports/supplier-usage") || hasPrefix(path, "/suppliers/score")) {
    return requirement("factory/intelligence/supplier-hub");
  }
  if (hasPrefix(path, "/mix/optimize") || hasPrefix(path, "/waste")) {
    return requirement("factory/intelligence/production-hub");
  }
  if (hasPrefix(path, "/financial-snapshot")) {
    return requirement("factory/analytics");
  }

  if (hasPrefix(path, "/ref-stock-transfers")) {
    return requirement("factory/vouchers", ["hide_tab_vouchers_transfer"]);
  }
  if (hasPrefix(path, "/stock-query-report")) {
    return requirement("factory/stock-query");
  }
}

function resolveBaleStockListAccess(path: string) {
  if (hasPrefix(path, "/bale-stock-list")) {
    return requirement("factory/stock-bale-list");
  }
  // The compact stock-count read is shared by the Bale Stock List and the
  // Container Loading scan. Keep the full bale list protected by its own page,
  // while allowing loading users to read only the aggregate availability counts
  // needed by the Invoicing > Loadings workflow.
  if (hasPrefix(path, "/bale-stock-count")) {
    return anyOf(
      requirement("factory/stock-bale-list"),
      requirement("factory/invoicing", ["hide_invoicing_loadings_tab"])
    );
  }
  if (hasPrefix(path, "/bales/relabel")) {
    return requirement("factory/bale-relabeling", ["hide_tab_relabeling_main"]);
  }
  if (hasPrefix(path, "/customer-loading")) {
    return requirement("factory/bales-hub", ["hide_tab_bales_customer_loading"]);
  }
  if (hasPrefix(path, "/bales/lookup")) {
    return requirement("factory/bales-hub", ["hide_tab_bales_barcode"]);
  }
  if (hasPrefix(path, "/bale-product-history")) {
    return requirement("factory/bales-hub", ["hide_tab_bales_history"]);
  }
  if (hasPrefix(path, "/bale-product-detail")) {
    return anyOf(requirement("factory/bales-hub", ["hide_tab_bales_products"]), requirement("factory/stock-query"));
  }
  if (hasPrefix(path, "/bale-product-images")) {
    return requirement("factory/bale-product-images");
  }
  if (hasPrefix(path, "/bale-lookup")) {
    return anyOf(
      requirement("factory/bale-tracking"),
      requirement("factory/invoicing", ["hide_invoicing_loadings_tab"])
    );
  }
}

function resolveBalePhotosAccess(path: string, req: Request) {
  if (hasPrefix(path, "/bale-photos")) {
    return requirement("factory/bales-hub", ["hide_tab_bales_history"]);
  }

  if (hasPrefix(path, "/bale-products") || hasPrefix(path, "/categories") || hasPrefix(path, "/french-catalog")) {
    if (path === "/bale-products/bulk-update-prices") {
      return requirement("factory/price-list");
    }
    if (path === "/bale-products/merge" || hasPrefix(path, "/bale-products/merge-stats")) {
      return requirement("factory/merge-bale-products");
    }
    if (isWrite(req)) {
      return requirement("factory/bales-hub", ["hide_tab_bales_products"]);
    }
    return anyOf(
      requirement("factory/bales-hub", ["hide_tab_bales_products"]),
      requirement("factory/price-list"),
      requirement("factory/invoicing", ["hide_invoicing_proformas_tab"]),
      requirement("factory/stock-entry", ["hide_tab_stockentry_entry"]),
      requirement("factory/production-comparison"),
      requirement("factory/intelligence/production-hub"),
      requirement("factory/stock-allocation-v5"),
      requirement("factory/location-inventory")
    );
  }

  if (hasPrefix(path, "/bales")) {
    return anyOf(
      requirement("factory/bales-hub"),
      requirement("factory/stock-entry"),
      requirement("factory/stock-bale-list"),
      requirement("factory/stock-allocation-v5"),
      requirement("factory/invoicing", ["hide_invoicing_loadings_tab"]),
      requirement("factory/production-report"),
      requirement("factory/intelligence/dashboard"),
      requirement("factory/intelligence/production-hub"),
      requirement("factory/production-comparison")
    );
  }
}
