import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Truck } from "lucide-react";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { shellText, type ShellMessageKey } from "@/i18n/catalog/shell";
import type { NavItem } from "@/components/sidebar/SidebarSectionGroup";

/** The heading of the first group in the phone page menu. */
export const QUICK_ENTRY_LABEL = "New entry";

interface QuickEntry extends Omit<NavItem, "title"> {
  titleKey: ShellMessageKey;
  /** The Factory setting that hides this voucher form from a user. */
  hideKey?: string;
}

const ERP_ENTRIES: readonly QuickEntry[] = [
  { titleKey: "shell.nav.newPayment", url: "/vouchers?tab=payment", icon: ArrowUpRight },
  { titleKey: "shell.nav.newReceipt", url: "/vouchers?tab=receipt", icon: ArrowDownLeft },
  { titleKey: "shell.nav.newStockTransfer", url: "/vouchers?tab=transfer", icon: ArrowLeftRight },
];

const FACTORY_ENTRIES: readonly QuickEntry[] = [
  { titleKey: "shell.nav.newLoading", url: "/factory/sales/loading/new", icon: Truck },
  {
    titleKey: "shell.nav.newPayment",
    url: "/factory/vouchers?tab=payment",
    icon: ArrowUpRight,
    hideKey: "hide_tab_vouchers_payment",
  },
  {
    titleKey: "shell.nav.newReceipt",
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
    .filter((entry) => isVisible({ title: "", icon: entry.icon, url: entry.url.split("?")[0] ?? entry.url }))
    .map(({ titleKey, url, icon }) => ({ title: shellText(titleKey), url, icon }));
}
