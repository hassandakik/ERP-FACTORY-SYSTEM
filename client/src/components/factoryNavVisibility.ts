// Extracted from ./useFactoryVisibleSections.ts: the role, feature-flag and per-company grant checks.
import { factoryPageAllowsRole, hasFactoryPageKey, resolveFactoryPage } from "@/app/factoryAccessRegistry";
import { factoryHubTabHideKey } from "@/pages/factory/config/navigationPresentation";

export interface FactoryMyAccess {
  fullAccess: boolean;
  pageKeys: string[];
  hiddenCostFields: string[];
}

export type FactorySettings = Record<string, unknown> | undefined;

type FactoryPage = NonNullable<ReturnType<typeof resolveFactoryPage>>;

function isFactoryPageFeatureEnabled(page: FactoryPage, settings: FactorySettings): boolean {
  if (!page.featureFlag) return true;
  const defaultOn = !!page.featureFlagDefaultOn;
  return defaultOn ? settings?.[page.featureFlag] !== false : settings?.[page.featureFlag] === true;
}

function hasFactoryPageGrant(page: FactoryPage, role: string | null | undefined, myAccess: FactoryMyAccess): boolean {
  // The ordinary Factory route guard bypasses per-user page lists for these roles.
  const privilegedRole = ["Admin", "Owner", "Developer"].includes(role ?? "");
  if (!privilegedRole && !myAccess.fullAccess && !hasFactoryPageKey(page, myAccess.pageKeys)) {
    return false;
  }
  return true;
}

export interface FactoryPageVisibilityInput {
  myAccess: FactoryMyAccess | undefined;
  settings: FactorySettings;
  role: string | null | undefined;
  isAdmin: boolean;
}

/** Whether a Factory destination may be shown (pinned, recent or sidebar). */
export function isFactoryPageUrlVisible(
  url: string,
  { myAccess, settings, role, isAdmin }: FactoryPageVisibilityInput
): boolean {
  const page = resolveFactoryPage(url);
  if (!page || !myAccess) return false; // Never show destinations before company grants resolve.
  if (url.includes("tab=sale-returns") && !isAdmin) return false;
  if (!factoryPageAllowsRole(page, role)) return false;
  if (!isFactoryPageFeatureEnabled(page, settings)) return false;
  return hasFactoryPageGrant(page, role, myAccess);
}

/** Pending/priority loadings tabs follow the loadings setting (and, on invoicing, its hide key). */
function isPendingLoadingsTabHidden(
  pathname: string,
  tab: string | null,
  hidden: string[],
  settings: FactorySettings
): boolean {
  if (!["pending", "priority"].includes(tab ?? "")) return false;
  if (pathname === "/factory/invoicing") {
    return hidden.includes("hide_invoicing_loadings_tab") || settings?.loadingsTabPendingEnabled === false;
  }
  return pathname === "/factory/sales/loadings" && settings?.loadingsTabPendingEnabled === false;
}

/** Whether a Factory hub tab (`?tab=` or `?section=`) may be shown. */
export function isFactoryHubTabUrlVisible(
  url: string,
  myAccess: FactoryMyAccess | undefined,
  settings: FactorySettings
): boolean {
  if (!myAccess) return false;
  const [pathname, query = ""] = url.split("?", 2);
  const params = new URLSearchParams(query);
  const tab = params.get("tab");
  const section = params.get("section");
  const hidden = myAccess.hiddenCostFields ?? [];
  const value = tab ?? section;
  const hideKey = factoryHubTabHideKey(pathname, value);
  if (hideKey && hidden.includes(hideKey)) return false;
  if (isPendingLoadingsTabHidden(pathname, tab, hidden, settings)) return false;
  if (pathname === "/factory/bales-hub" && tab === "barcode" && settings?.balesTabBarcodeEnabled === false)
    return false;
  return true;
}
