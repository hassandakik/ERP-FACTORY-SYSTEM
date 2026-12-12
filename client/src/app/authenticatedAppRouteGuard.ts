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

export function resolveAuthenticatedAppRoute({
  currentLocation,
  companyType,
  isAdminOwner,
  userRole,
  myAccess,
  myAccessLoading,
  myAccessError,
  myAccessDenied = false,
  factorySettings,
}: ResolveAuthenticatedAppRouteOptions) {
  const isPropertiesCompany = companyType === "properties";
  const isPropertiesRoute = currentLocation.startsWith("/properties/");
  const isSupplierPartnerCompany = companyType === "supplier_partner";
  const isSupplierPartnerRoute = currentLocation === "/sp" || currentLocation.startsWith("/sp/");
  const isRetailCompany = companyType === "retail";
  const isRetailRoute = currentLocation === "/retail" || currentLocation.startsWith("/retail/");
  const isFactoryCompany = companyType === "factory" || companyType === "factory_v2";
  const isFactoryRoute = currentLocation.startsWith("/factory/");
  const hasErpAccess = !isFactoryCompany || !myAccess || myAccess.hasErpAccess;
  const hasFactoryAccess = isFactoryCompany && (!myAccess || myAccess.hasFactoryAccess);
  const factoryDefaultPage = computeFactoryDefaultPage(myAccess, userRole);
  const isFactoryBootstrapExemptRoute =
    currentLocation === "/my-settings" || currentLocation === "/intercompany-requests";
  const isFactoryBootstrapRoute = isFactoryCompany && (isFactoryRoute || !isFactoryBootstrapExemptRoute);

  let decision: AuthenticatedAppRouteDecision = { kind: "continue" };

  // Explicit denials are not stale assets or a slow connection. Never mount a
  // Factory page using an older grant after a server denial, or redirect a
  // disabled Factory profile repeatedly between the root and a Factory page.
  if (
    isFactoryCompany &&
    !hasRolePermission(userRole, "pos.terminal") &&
    (myAccessDenied || myAccess?.hasFactoryAccess === false)
  ) {
    decision = { kind: "access-denied" };
  } else if (
    // All Daybook is intentionally unavailable to ERP Tester, including direct links.
    hasRolePermission(userRole, "restricted.erp_tester") &&
    (currentLocation === "/transaction-journal" || currentLocation.startsWith("/transaction-journal/"))
  ) {
    decision = { kind: "redirect", to: "/daybook" };
  } else if (
    hasRolePermission(userRole, "restricted.erp_tester") &&
    /(?:^|[\\/_-])(?:settings|configuration|setup)(?=$|[\\/_-])/.test(currentLocation.toLowerCase())
  ) {
    const fallback = isPropertiesCompany
      ? "/properties/daybook"
      : isFactoryCompany
        ? factoryDefaultPage === "/my-settings"
          ? "/factory/production-report"
          : factoryDefaultPage
        : isSupplierPartnerCompany
          ? "/sp"
          : "/tracking";
    decision = { kind: "redirect", to: fallback };
  } else if (isPropertiesCompany && currentLocation === "/my-settings") {
    decision = { kind: "redirect", to: "/properties/my-settings" };
  } else if (isPropertiesCompany && currentLocation === "/help-training") {
    decision = { kind: "redirect", to: "/properties/help-training" };
  } else if (isPropertiesCompany && currentLocation === "/balance-repair") {
    decision = { kind: "redirect", to: "/properties/balance-repair" };
  } else if (isPropertiesCompany && !isPropertiesRoute) {
    decision = { kind: "redirect", to: "/properties/daybook" };
  } else if (isPropertiesRoute && !isPropertiesCompany) {
    decision = { kind: "redirect", to: isRetailCompany ? retailWorkspaceLandingPath(userRole) : "/" };
  } else if (isSupplierPartnerRoute && !isSupplierPartnerCompany) {
    decision = { kind: "redirect", to: isRetailCompany ? retailWorkspaceLandingPath(userRole) : "/tracking" };
  } else if (
    isSupplierPartnerCompany &&
    (currentLocation === "/sp/migration" || currentLocation === "/sp/gc-migration")
  ) {
    decision = { kind: "redirect", to: "/sp/setup" };
  } else if (isSupplierPartnerCompany && isSupplierPartnerRoute && !SUPPLIER_PARTNER_PATHS.has(currentLocation)) {
    decision = { kind: "redirect", to: "/sp" };
  } else if (isRetailRoute && !isRetailCompany) {
    decision = { kind: "redirect", to: "/tracking" };
  } else if (
    isRetailCompany &&
    (currentLocation === "/retail/selling" ||
      currentLocation === "/retail/quick-add" ||
      currentLocation === "/retail/stock" ||
      currentLocation === "/optional-vouchers")
  ) {
    // Unused retail workspaces are retired; old bookmarks return to inventory.
    decision = { kind: "redirect", to: "/retail/inventory" };
  } else if (
    isRetailCompany &&
    (currentLocation === "/" || currentLocation === "/retail/dashboard" || currentLocation === "/tracking")
  ) {
    // Keep the normal dashboard for authorized Retail users; POS and read-only roles need their own landing.
    decision = { kind: "redirect", to: retailWorkspaceLandingPath(userRole) };
  } else if (
    isRetailCompany &&
    (currentLocation === "/stock-transfer-order" || currentLocation.startsWith("/stock-transfer-order/"))
  ) {
    // Stock transfers are accessed through the Retail-visible Vouchers transfer tab.
    decision = { kind: "redirect", to: "/vouchers?tab=transfer" };
  } else if (isRetailCompany && currentLocation === "/pos") {
    // Retail uses the variant-aware POS rather than the legacy stock-item POS.
    decision = { kind: "redirect", to: "/retail/pos" };
  } else if (isRetailCompany && RETAIL_INVENTORY_ALIASES.has(currentLocation)) {
    // Only inventory is specialized; accounting, vouchers, parties, daybook, etc. stay on normal ERP routes.
    decision = { kind: "redirect", to: "/retail/inventory" };
  } else if (isFactoryRoute && !isFactoryCompany) {
    decision = { kind: "redirect", to: isRetailCompany ? retailWorkspaceLandingPath(userRole) : "/" };
  } else if (isFactoryBootstrapRoute && myAccessLoading && myAccess === undefined) {
    decision = { kind: "loading" };
  } else if (isFactoryBootstrapRoute && myAccess === undefined && !myAccessError) {
    decision = { kind: "loading" };
  } else if (isFactoryBootstrapRoute && myAccess === undefined && myAccessError) {
    decision = { kind: "bootstrap-error" };
  } else if (
    isFactoryCompany &&
    !isFactoryRoute &&
    currentLocation !== "/my-settings" &&
    currentLocation !== "/intercompany-requests"
  ) {
    decision = { kind: "redirect", to: factoryDefaultPage };
  } else if (isFactoryRoute && !hasFactoryAccess) {
    decision = { kind: "redirect", to: "/" };
  } else {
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
      decision = { kind: "redirect", to: factoryGuardRedirect };
    }
  }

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
