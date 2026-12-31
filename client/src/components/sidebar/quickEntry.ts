import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Truck } from "lucide-react";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { NavItem } from "@/components/sidebar/SidebarSectionGroup";

/** The heading of the first group in the phone page menu. */
export const QUICK_ENTRY_LABEL = "New entry";

interface QuickEntry extends NavItem {
  /** The Factory setting that hides this voucher form from a user. */
  hideKey?: string;
}

const ERP_ENTRIES: readonly QuickEntry[] = [
  { title: "New payment", url: "/vouchers?tab=payment", icon: ArrowUpRight },
  { title: "New receipt", url: "/vouchers?tab=receipt", icon: ArrowDownLeft },
  { title: "New stock transfer", url: "/vouchers?tab=transfer", icon: ArrowLeftRight },
];

const FACTORY_ENTRIES: readonly QuickEntry[] = [
  { title: "New loading", url: "/factory/sales/loading/new", icon: Truck },
  {
    title: "New payment",
    url: "/factory/vouchers?tab=payment",
    icon: ArrowUpRight,
    hideKey: "hide_tab_vouchers_payment",
  },
  {
    title: "New receipt",
    url: "/factory/vouchers?tab=receipt",
    icon: ArrowDownLeft,
    hideKey: "hide_tab_vouchers_receipt",
  },
];

/**
 * The forms staff open every day, one tap from the phone menu instead of a page and a form picker.
 * They are links to pages the person may already open; read-only users have nothing to enter.
 */
export function quickEntryItems(
  shell: "erp" | "factory",
  role: string | null | undefined,
  isVisible: (page: NavItem) => boolean,
  hiddenKeys: readonly string[] = []
): NavItem[] {
  if (hasRolePermission(role, "restricted.view_only")) return [];
  return (shell === "erp" ? ERP_ENTRIES : FACTORY_ENTRIES)
    .filter((entry) => !entry.hideKey || !hiddenKeys.includes(entry.hideKey))
    .filter((entry) => isVisible({ ...entry, url: entry.url.split("?")[0] ?? entry.url }))
    .map(({ title, url, icon }) => ({ title, url, icon }));
}
