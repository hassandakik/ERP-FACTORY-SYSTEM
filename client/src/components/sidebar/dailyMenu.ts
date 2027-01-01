import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { NAV_COLOR } from "@/components/sidebar/sidebarPrimitives";
import type { NavSection } from "@/components/sidebar/SidebarSectionGroup";

/** A menu this short is already easy to scan, so it keeps its normal groups. */
const SHORT_MENU_PAGES = 8;

/**
 * What each job opens every day, taken from the usage log. A person sees the ones they were
 * granted, so an accountant gets the accounting pages and a warehouse worker the stock pages.
 */
const DAILY_PAGES: ReadonlySet<string> = new Set([
  // ERP: accounting, then stock and sales.
  "/accounts",
  "/payroll",
  "/sales-report",
  "/inventory",
  "/stock",
  "/sales-tools",
  "/pos",
  // Factory: production floor, loading, then the office.
  "/factory/stock-entry",
  "/factory/bales-hub",
  "/factory/raw-materials",
  "/factory/location-inventory",
  "/factory/invoicing",
  "/factory/pos",
  "/factory/waste-dispatch",
  "/factory/containers-hub",
  "/factory/payroll-hub",
  "/factory/parties",
]);

export const DAILY_SECTION = "Daily pages";
export const MORE_SECTION = "More pages";

/**
 * The menu of a staff member: the pages of their daily work, then everything else under one
 * folded group. Admins, Owners and Developers run the whole system and keep the full groups.
 * This only arranges links the person may already open; it never grants or removes access.
 */
export function dailyMenuSections<T extends NavSection>(sections: T[], role: string | null | undefined): NavSection[] {
  const items = sections.flatMap((section) => section.items);
  if (hasRolePermission(role, "company.privileged") || items.length <= SHORT_MENU_PAGES) return sections;
  const daily = items.filter((item) => DAILY_PAGES.has(item.url));
  const more = items.filter((item) => !DAILY_PAGES.has(item.url));
  if (daily.length === 0 || more.length === 0) return sections;
  return [
    { label: DAILY_SECTION, color: NAV_COLOR.pinned, items: daily },
    { label: MORE_SECTION, color: NAV_COLOR.utility, items: more },
  ];
}
