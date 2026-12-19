import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { computeFactoryDefaultPage, computeFactoryGuardRedirect } from "./factoryAccessGuard";
import { retailWorkspaceLandingPath } from "@shared/retailWorkspaceLanding";
import type { FactoryAccess } from "./useAuthenticatedAppData";

const SUPPLIER_PARTNER_PATHS = new Set([
  "/sp",
  "/sp/golden-coast",
  "/sp/reports",
  "/sp/opening-stock",
  "/sp/aliases",
  "/sp/setup",
  "/sp/migration",
  "/sp/gc-migration",
]);

const RETAIL_INVENTORY_ALIASES = new Set(["/inventory", "/stock", "/location-inventory", "/stock-items"]);

export type AuthenticatedAppRouteDecision =
  | { kind: "continue" }
  | { kind: "loading" }
  | { kind: "bootstrap-error" }
  | { kind: "access-denied" }
  | { kind: "redirect"; to: string };

interface ResolveAuthenticatedAppRouteOptions {
  currentLocation: string;
  companyType?: string | null;
  isAdminOwner: boolean;
  userRole?: string | null;
  myAccess?: FactoryAccess;
  myAccessLoading: boolean;
  myAccessError: boolean;
  myAccessDenied?: boolean;
  factorySettings?: Record<string, unknown>;
}

function routeContext(options: ResolveAuthenticatedAppRouteOptions) {
  const { currentLocation, companyType, myAccess, userRole } = options;
  const isPropertiesCompany = companyType === "properties";
  const isPropertiesRoute = currentLocation.startsWith("/properties/");
  const isSupplierPartnerCompany = companyType === "supplier_partner";
  const isSupplierPartnerRoute = currentLocation === "/sp" || currentLocation.startsWith("/sp/");
  const isRetailCompany = companyType === "retail";
  const isRetailRoute = currentLocation === "/retail" || currentLocation.startsWith("/retail/");
  const isFactoryCompany = isFactoryType(companyType);
  const isFactoryRoute = currentLocation.startsWith("/factory/");
  const hasErpAccess = !isFactoryCompany || !myAccess || myAccess.hasErpAccess;
  const hasFactoryAccess = isFactoryCompany && (!myAccess || myAccess.hasFactoryAccess);
  const factoryDefaultPage = computeFactoryDefaultPage(myAccess, userRole);
  const isFactoryBootstrapExemptRoute =
    currentLocation === "/my-settings" || currentLocation === "/intercompany-requests";
  const isFactoryBootstrapRoute = isFactoryCompany && (isFactoryRoute || !isFactoryBootstrapExemptRoute);
  return {
    ...options,
    isPropertiesCompany,
    isPropertiesRoute,
    isSupplierPartnerCompany,
    isSupplierPartnerRoute,
    isRetailCompany,
    isRetailRoute,
    isFactoryCompany,
    isFactoryRoute,
    hasErpAccess,
    hasFactoryAccess,
    factoryDefaultPage,
    isFactoryBootstrapRoute,
  };
}
type RouteContext = ReturnType<typeof routeContext>;
export function resolveAuthenticatedAppRoute(options: ResolveAuthenticatedAppRouteOptions) {
  const context = routeContext(options);
  const {
    isPropertiesCompany,
    isPropertiesRoute,
    isRetailCompany,
    isRetailRoute,
    isFactoryCompany,
    isFactoryRoute,
    hasErpAccess,
    factoryDefaultPage,
  } = context;
  const decision =
    checkFactoryDenial(context) ??
    checkTesterNavigation(context) ??
    propertiesNavigation(context) ??
    partnerNavigation(context) ??
    retailNavigation(context) ??
    factoryNavigation(context) ??
    pagePermission(context);
  return {
    decision,
    isPropertiesCompany,
    isPropertiesRoute,
    isRetailCompany,
    isRetailRoute,
    isFactoryCompany,
    isFactoryRoute,
    hasErpAccess,
    factoryDefaultPage,
  };
}
function checkFactoryDenial({
  myAccessDenied,
  userRole,
  myAccess,
  isFactoryCompany,
}: RouteContext): AuthenticatedAppRouteDecision | undefined {
  // Explicit denials are not stale assets or a slow connection. Never mount a
  // Factory page using an older grant after a server denial, or redirect a
  // disabled Factory profile repeatedly between the root and a Factory page.
  if (
    isFactoryCompany &&
    !hasRolePermission(userRole, "pos.terminal") &&
    (myAccessDenied || myAccess?.hasFactoryAccess === false)
  ) {
    return { kind: "access-denied" };
  }
}
function checkTesterNavigation({
  userRole,
  currentLocation,
  isFactoryCompany,
  isPropertiesCompany,
  isSupplierPartnerCompany,
  factoryDefaultPage,
}: RouteContext): AuthenticatedAppRouteDecision | undefined {
  if (
    // All Daybook is intentionally unavailable to ERP Tester, including direct links.
    hasRolePermission(userRole, "restricted.erp_tester") &&
    (currentLocation === "/transaction-journal" || currentLocation.startsWith("/transaction-journal/"))
  ) {
    return { kind: "redirect", to: "/daybook" };
  } else if (
    hasRolePermission(userRole, "restricted.erp_tester") &&
    /(?:^|[\\/_-])(?:settings|configuration|setup)(?=$|[\\/_-])/.test(currentLocation.toLowerCase())
  ) {
    const fallback = testerFallback(
      isPropertiesCompany,
      isFactoryCompany,
      isSupplierPartnerCompany,
      factoryDefaultPage
    );
    return { kind: "redirect", to: fallback };
  }
}
function propertiesNavigation({
  userRole,
  currentLocation,
  isPropertiesCompany,
  isPropertiesRoute,
  isRetailCompany,
}: RouteContext): AuthenticatedAppRouteDecision | undefined {
  if (!isPropertiesCompany) {
    if (isPropertiesRoute)
      return { kind: "redirect", to: isRetailCompany ? retailWorkspaceLandingPath(userRole) : "/" };
    return;
  }
  if (["/my-settings", "/help-training", "/balance-repair"].includes(currentLocation))
    return { kind: "redirect", to: "/properties" + currentLocation };
  if (!isPropertiesRoute) return { kind: "redirect", to: "/properties/daybook" };
}
function partnerNavigation({
  userRole,
  currentLocation,
  isRetailCompany,
  isSupplierPartnerRoute,
  isSupplierPartnerCompany,
}: RouteContext): AuthenticatedAppRouteDecision | undefined {
  if (isSupplierPartnerRoute && !isSupplierPartnerCompany) {
    return { kind: "redirect", to: isRetailCompany ? retailWorkspaceLandingPath(userRole) : "/tracking" };
  } else if (
    isSupplierPartnerCompany &&
    (currentLocation === "/sp/migration" || currentLocation === "/sp/gc-migration")
  ) {
    return { kind: "redirect", to: "/sp/setup" };
  } else if (isSupplierPartnerCompany && isSupplierPartnerRoute && !SUPPLIER_PARTNER_PATHS.has(currentLocation)) {
    return { kind: "redirect", to: "/sp" };
  }
}
function retailNavigation({
  currentLocation,
  isRetailCompany,
  isRetailRoute,
  userRole,
}: RouteContext): AuthenticatedAppRouteDecision | undefined {
  if (!isRetailCompany) return isRetailRoute ? { kind: "redirect", to: "/tracking" } : undefined;
  if (["/retail/selling", "/retail/quick-add", "/retail/stock", "/optional-vouchers"].includes(currentLocation))
    return { kind: "redirect", to: "/retail/inventory" };
  if (["/", "/retail/dashboard", "/tracking"].includes(currentLocation))
    return { kind: "redirect", to: retailWorkspaceLandingPath(userRole) };
  if (currentLocation === "/stock-transfer-order" || currentLocation.startsWith("/stock-transfer-order/"))
    return { kind: "redirect", to: "/vouchers?tab=transfer" };
  if (currentLocation === "/pos") return { kind: "redirect", to: "/retail/pos" };
  if (RETAIL_INVENTORY_ALIASES.has(currentLocation)) return { kind: "redirect", to: "/retail/inventory" };
}
function factoryNavigation({
  isFactoryCompany,
  isFactoryRoute,
  isRetailCompany,
  userRole,
  isFactoryBootstrapRoute,
  myAccess,
  myAccessError,
  myAccessLoading,
  factoryDefaultPage,
  hasFactoryAccess,
}: RouteContext): AuthenticatedAppRouteDecision | undefined {
  if (isFactoryRoute && !isFactoryCompany)
    return { kind: "redirect", to: isRetailCompany ? retailWorkspaceLandingPath(userRole) : "/" };
  if (isFactoryBootstrapRoute && myAccess === undefined) return factoryLoadState(myAccessLoading, myAccessError);
  if (isFactoryBootstrapRoute && !isFactoryRoute) return { kind: "redirect", to: factoryDefaultPage };
  if (isFactoryRoute && !hasFactoryAccess) return { kind: "redirect", to: "/" };
}
function pagePermission({
  isFactoryRoute,
  isAdminOwner,
  userRole,
  myAccess,
  factorySettings,
  factoryDefaultPage,
  currentLocation,
}: RouteContext): AuthenticatedAppRouteDecision {
  const factoryGuardRedirect = computeFactoryGuardRedirect({
    isFactoryRoute,
    isAdminOwner,
    userRole,
    myAccess,
    factorySettings,
    factoryDefaultPage,
    currentLocation,
  });
  if (factoryGuardRedirect) {
    return { kind: "redirect", to: factoryGuardRedirect };
  }
  return { kind: "continue" };
}
function isFactoryType(type?: string | null) {
  return type === "factory" || type === "factory_v2";
}
function testerFallback(properties: boolean, factory: boolean, partner: boolean, defaultPage: string) {
  if (properties) return "/properties/daybook";
  if (factory) return defaultPage === "/my-settings" ? "/factory/production-report" : defaultPage;
  return partner ? "/sp" : "/tracking";
}
function factoryLoadState(pending: boolean, error: boolean): AuthenticatedAppRouteDecision {
  return pending || !error ? { kind: "loading" } : { kind: "bootstrap-error" };
}
