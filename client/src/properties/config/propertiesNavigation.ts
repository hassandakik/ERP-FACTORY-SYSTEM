import { isHiddenPage } from "@shared/hiddenPages";
import { COMPANY_ROLE_NAMES, hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Company } from "@/contexts/CompanyContext";
import { PROPERTIES_NAVIGATION, type PropertiesCapability, type NavEntry } from "./propertiesNavigationHelpers";
export { PROPERTIES_NAVIGATION, type PropertiesCapability } from "./propertiesNavigationHelpers";

export const PROPERTIES_RENTAL_TABS = [
  { value: "warehouses", label: "Warehouses", path: "/properties/rentals" },
  { value: "shops", label: "Shops", path: "/properties/rentals?tab=shops" },
  { value: "payments", label: "Payments", path: "/properties/rentals?tab=payments" },
] as const;
export type PropertiesRentalTab = (typeof PROPERTIES_RENTAL_TABS)[number]["value"];

/** Retain replacement redirects; no history entries should be added. */
export const PROPERTIES_LEGACY_RENTAL_REDIRECTS = {
  "/properties/rental/warehouses": "/properties/rentals",
  "/properties/rental/shops": "/properties/rentals?tab=shops",
  "/properties/rental/payments": "/properties/rentals?tab=payments",
} as const;

/** Resolve a concrete Properties pathname, retaining dynamic ledger/voucher
 * routes and valid rental tab URLs without accepting unrelated prefixes.
 * Hidden compatibility routes are still eligible for direct navigation.
 */
export function findPropertiesNavigationEntry(pathOrUrl: string): NavEntry | undefined {
  const [pathname, query = ""] = pathOrUrl.split("?", 2);
  const decodedPath = pathname.endsWith("/") && pathname.length > 1 ? pathname.slice(0, -1) : pathname;
  const queryTab = new URLSearchParams(query).get("tab");
  const candidate =
    decodedPath === "/properties/rentals" && (queryTab === "shops" || queryTab === "payments")
      ? `/properties/rentals?tab=${queryTab}`
      : decodedPath;
  const exact = PROPERTIES_NAVIGATION.find((entry) => entry.path === candidate);
  if (exact) return exact;
  const segments = decodedPath.split("/");
  return PROPERTIES_NAVIGATION.find((entry) => {
    if (!entry.path.includes("/:")) return false;
    const pattern = entry.path.split("/");
    return (
      pattern.length === segments.length &&
      pattern.every((part, index) => (part.startsWith(":") ? segments[index].length > 0 : part === segments[index]))
    );
  });
}

export type PropertiesSessionIdentity = {
  role?: string | null;
  currentRole?: string | null;
};

/**
 * Frontend route visibility is scoped to the current selected Properties
 * company. A missing/unknown assignment must not inherit a privileged role
 * cached from another company or session. UI gates only: backend authorization
 * still independently checks current active-company assignments.
 */
export function propertiesEffectiveRole(
  user: PropertiesSessionIdentity | null | undefined,
  selectedCompany: Pick<Company, "companyType" | "role"> | null | undefined
): string | null {
  if (!selectedCompany || selectedCompany.companyType !== "properties") return null;
  const role = selectedCompany.role?.trim();
  return role || null;
}

export function canUsePropertiesCapability(
  capability: PropertiesCapability,
  user: PropertiesSessionIdentity | null | undefined,
  selectedCompany: Pick<Company, "companyType" | "role"> | null | undefined
): boolean {
  const role = propertiesEffectiveRole(user, selectedCompany);
  if (role === null) return false;
  if (capability === "workspace") return true;
  if (capability === "allDaybook")
    return (
      COMPANY_ROLE_NAMES.some((knownRole) => knownRole === role) &&
      !hasRolePermission(role, "restricted.erp_tester") &&
      !hasRolePermission(role, "pos.terminal")
    );
  if (capability === "personal") return !hasRolePermission(role, "restricted.erp_tester");
  if (capability === "inventory") return hasRolePermission(role, "company.privileged");
  if (capability === "trading") return hasRolePermission(role, "company.owner_or_developer");
  if (capability === "admin") return hasRolePermission(role, "system.admin");
  return hasRolePermission(role, "system.developer");
}

export function canNavigateProperties(
  path: string,
  user: PropertiesSessionIdentity | null | undefined,
  company: Pick<Company, "companyType" | "role"> | null | undefined
): boolean {
  const entry = isHiddenPage(path) ? undefined : findPropertiesNavigationEntry(path);
  return entry ? canUsePropertiesCapability(entry.capability, user, company) : false;
}

/**
 * Authoritative Properties deterministic Back/Escape destination.
 * Derive parents from the same manifest used by navigation capabilities.
 * Historical rental aliases keep their existing tab-specific destinations.
 *
 * Older ledger bookmarks can contain a single YYYY-MM segment instead of
 * /:year/:month; both variants return to the matching account ledger.
 * Unknown or malformed paths have no parent.
 */
export function getPropertiesParentRoute(pathOrUrl: string): string | null {
  const pathname = pathOrUrl.split(/[?#]/, 1)[0].replace(/\/$/, "");
  if (!pathname.startsWith("/properties/")) return null;

  if (Object.prototype.hasOwnProperty.call(PROPERTIES_LEGACY_RENTAL_REDIRECTS, pathname)) {
    if (pathname === "/properties/rental/warehouses") return "/properties/rentals?tab=warehouses";
    return PROPERTIES_LEGACY_RENTAL_REDIRECTS[pathname as keyof typeof PROPERTIES_LEGACY_RENTAL_REDIRECTS];
  }

  const entry = findPropertiesNavigationEntry(pathname);
  if (entry?.parent) {
    const matchedAccountId = pathname.match(/^\/properties\/ledger-vouchers\/([^/]+)\/(?:[^/]+\/[^/]+|[^/]+)$/);
    if (entry.path.includes(":accountId") && entry.path.startsWith("/properties/ledger-vouchers/")) {
      return matchedAccountId ? `/properties/ledger-monthly/${matchedAccountId[1]}` : null;
    }
    return entry.parent;
  }

  // One-segment period bookmarks predate the /:year/:month route shape.
  const legacyLedger = pathname.match(/^\/properties\/ledger-vouchers\/([^/]+)\/[^/]+$/);
  if (legacyLedger) return `/properties/ledger-monthly/${legacyLedger[1]}`;
  return null;
}
