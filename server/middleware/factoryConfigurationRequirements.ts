import type { Request } from "express";
import {
  INTELLIGENCE_SETTINGS_PAGE_KEY,
  intelligenceFeature,
  isIntelligenceFeatureKey,
} from "@shared/factoryIntelligence/features";
import {
  anyOf,
  hasPrefix,
  isWrite,
  requirement,
  type FactoryApiAccessRequirement,
} from "./factoryBackendAccessBoundaryRules";

/** `/intelligence-suite/<feature>/…` belongs to that feature's page, so the page grant covers its API too. */
function resolveIntelligenceSuite(path: string): FactoryApiAccessRequirement | null {
  if (!hasPrefix(path, "/intelligence-suite")) return null;
  const segment = path.split("/")[2];
  // Settings, and any unknown segment, stay with the owner-level settings page.
  return requirement(
    isIntelligenceFeatureKey(segment) ? intelligenceFeature(segment).pageKey : INTELLIGENCE_SETTINGS_PAGE_KEY
  );
}

function isAdministrativeRoute(path: string) {
  return (
    hasPrefix(path, "/users") ||
    hasPrefix(path, "/admin") ||
    path === "/admin-verify" ||
    path === "/import-company-data" ||
    path === "/export-company-data" ||
    // The reviewed bale/mix re-cost (preview and Owner apply, wave 11) is a cost
    // repair like /repair-perkg-prices; the retired /bales/backfill-costs (410)
    // now falls to the Bales parent below.
    hasPrefix(path, "/bale-cost") ||
    path === "/bilingual-snapshots/backfill" ||
    path === "/bilingual-snapshots/diagnose"
  );
}

function isConfigurationAsset(path: string) {
  return (
    hasPrefix(path, "/settings") ||
    hasPrefix(path, "/label-design-colors") ||
    hasPrefix(path, "/label-banners") ||
    hasPrefix(path, "/customer-logos") ||
    /^\/customers\/\d+\/logos(?:\/|$)/.test(path)
  );
}

export function resolveConfigurationAccess(req: Request, path: string): FactoryApiAccessRequirement | null {
  if (path === "/print-settings-authorize" && req.method === "POST") {
    return anyOf(
      requirement("factory/stock-entry"),
      requirement("factory/bales-hub"),
      requirement("factory/bale-relabeling")
    );
  }
  const intelligence = resolveIntelligenceSuite(path);
  if (intelligence) return intelligence;
  // Admin/configuration mutation surfaces. Operational reads of label assets,
  // customer logos and common Factory settings remain available to the pages
  // that render/print them; changing configuration requires Settings access.
  if (isAdministrativeRoute(path) || (isConfigurationAsset(path) && isWrite(req))) {
    return requirement("factory/settings");
  }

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
