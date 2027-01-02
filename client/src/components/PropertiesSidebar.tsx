import { isHiddenPage } from "@shared/hiddenPages";
import {
  Book,
  ScrollText,
  Boxes,
  FolderPlus,
  Receipt,
  Ship,
  Landmark,
  LayoutDashboard,
  Settings,
  Building2,
  ClipboardList,
  KeyRound,
  BarChart2,
  UserRound,
  Package,
  Users,
  Calculator,
} from "lucide-react";
import { Sidebar, SidebarContent } from "@/components/ui/sidebar";
import { useMemo } from "react";
import { useRecentNav } from "@/hooks/use-recent-nav";
import { useCompany } from "@/contexts/CompanyContext";
import { Clock, LifeBuoy } from "lucide-react";
import type { ShellUser } from "@/app/shellUser";
import { canUsePropertiesCapability, canNavigateProperties } from "@/properties/config/propertiesNavigation";
import {
  ModuleHeader,
  ModuleFooter,
  PinnedNavList,
  SidebarFlatLink,
  SidebarSectionGroup,
  usePinnedOrder,
  useOpenSections,
  MODULE_ACCENT,
  NAV_COLOR,
  type NavItem,
  type NavSection,
} from "@/components/sidebar/sidebarPrimitives";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog, shellText } from "@/i18n/catalog/shell";

/**
 * Same layout as the ERP sidebar (pinned links, then collapsed groups, then
 * Tools), pointing at the Properties routes.
 */
export const PROPERTIES_NAV_SECTIONS: NavSection[] = [
  {
    label: "Inventory",
    color: NAV_COLOR.inventory,
    items: [
      { title: "Stock", url: "/properties/stock", icon: Package },
      { title: "Containers", url: "/properties/containers", icon: Boxes },
      { title: "Suppliers", url: "/properties/suppliers", icon: Users },
      { title: "Profit Check", url: "/properties/supplier-profit-check", icon: Calculator },
    ],
  },
  {
    label: "Accounting",
    color: NAV_COLOR.accounting,
    items: [{ title: "Accounts", url: "/properties/accounts", icon: Landmark }],
  },
  {
    label: "Accounting Tools",
    color: NAV_COLOR.accounting,
    items: [{ title: "Accounting Toolbox", url: "/properties/accounting/toolbox", icon: ClipboardList }].filter(
      (item) => !isHiddenPage(item.url)
    ),
  },
  {
    label: "Analytics",
    color: NAV_COLOR.analytics,
    items: [{ title: "Analytics", url: "/properties/analytics", icon: BarChart2 }],
  },
  {
    label: "Rentals",
    color: NAV_COLOR.rentals,
    // The Rentals hub already has Warehouses, Shops and Payments tabs.
    items: [{ title: "Rentals", url: "/properties/rentals", icon: Building2 }],
  },
];

/** Bottom "Tools" links, as in the ERP sidebar. */
export const PROPERTIES_UTILITY_ITEMS: NavItem[] = [{ title: "Create", url: "/properties/create", icon: FolderPlus }];

/** One visibility policy for Properties sidebar and command search.
 * These routes are only registered for Developer in PropertiesRoutes.
 */
export function getPropertiesVisibleNavSections(isDeveloper: boolean, canUseInventory = false): NavSection[] {
  return PROPERTIES_NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) =>
      canNavigateProperties(item.url, null, {
        companyType: "properties",
        role: isDeveloper
          ? shellText("shell.developer")
          : canUseInventory
            ? shellText("shell.owner")
            : shellText("shell.user"),
      })
    ),
  })).filter((section) => section.items.length > 0);
}

/** Pinned links in the ERP order: Tracking, Dashboard, Agent Ledger, Daybook, Vouchers. */
export const PROPERTIES_PINNED_DEFAULTS: NavItem[] = [
  { title: "Tracking", url: "/properties/tracking", icon: Ship },
  { title: "Dashboard", url: "/properties/dashboard", icon: LayoutDashboard },
  { title: "Agent Ledger", url: "/properties/agents", icon: UserRound },
  { title: "Global Ledger", url: "/properties/global-ledger", icon: UserRound },
  { title: "Daybook", url: "/properties/daybook", icon: Book },
  { title: "All Daybook", url: "/properties/transaction-journal", icon: ScrollText },
  { title: "Vouchers", url: "/properties/vouchers", icon: Receipt },
];

export function PropertiesSidebar({ user, onLogout }: { user?: ShellUser; onLogout: () => void | Promise<void> }) {
  const { t } = useModuleTranslation(shellCatalog);
  const { selectedCompany } = useCompany();
  const isAdmin = canUsePropertiesCapability("admin", user, selectedCompany);
  const isDeveloper = canUsePropertiesCapability("developer", user, selectedCompany);
  const canUseInventory = canUsePropertiesCapability("inventory", user, selectedCompany);
  const canOpenPersonalSettings = canUsePropertiesCapability("personal", user, selectedCompany);
  // These pages are pinned at the top and should not also appear in
  // collapsible sections. Keep the registry entries for command search.
  const visibleSections = useMemo(
    () => getPropertiesVisibleNavSections(isDeveloper, canUseInventory),
    [isDeveloper, canUseInventory]
  );
  const isItemVisible = (item: NavItem) => canNavigateProperties(item.url, user, selectedCompany);
  const visibleUtilityItems = PROPERTIES_UTILITY_ITEMS.filter(isItemVisible);

  const { items: pinnedItems, reorder: reorderPinned } = usePinnedOrder(
    "properties-pinned-order-erp",
    PROPERTIES_PINNED_DEFAULTS
  );

  const { openSections, toggleSection } = useOpenSections(visibleSections);

  const allNavItems = useMemo(
    () => [...PROPERTIES_PINNED_DEFAULTS, ...visibleSections.flatMap((s) => s.items), ...PROPERTIES_UTILITY_ITEMS],
    [visibleSections]
  );
  const recentItems = useRecentNav(allNavItems, selectedCompany?.id, isItemVisible);

  const testIdFor = (i: NavItem) => `link-properties-${i.url.split("/").pop()}`;

  return (
    <Sidebar className="flex! premium-shell-sidebar">
      <BusinessOsModuleHeader />

      <SidebarContent className="premium-nav-scroll px-3 py-2 overflow-y-auto">
        <PinnedNavList
          items={pinnedItems}
          color={NAV_COLOR.pinned}
          onReorder={reorderPinned}
          isVisible={isItemVisible}
          testIdFor={testIdFor}
        />

        <div className="space-y-1">
          {visibleSections.map((section) => (
            <SidebarSectionGroup
              key={section.label}
              section={section}
              isOpen={openSections.has(section.label)}
              onToggle={() => toggleSection(section.label)}
              sectionTestId={`button-section-${section.label.toLowerCase().replace(/\s+/g, "-")}`}
              testIdFor={testIdFor}
            />
          ))}
        </div>

        {recentItems.length > 0 && (
          <div className="mt-3">
            <p className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
              {t("shell.recent")}
            </p>
            <div className="space-y-0.5">
              {recentItems.map((item) => (
                <SidebarFlatLink
                  key={item.url}
                  href={item.url}
                  icon={Clock}
                  label={item.title}
                  testId={`link-props-recent-${item.url.replace(/\//g, "-")}`}
                />
              ))}
            </div>
          </div>
        )}

        {visibleUtilityItems.length > 0 && (
          <div className="mt-4">
            <p className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
              {t("shell.tools")}
            </p>
            <div className="space-y-0.5">
              {visibleUtilityItems.map((item) => (
                <SidebarFlatLink
                  key={item.url}
                  href={item.url}
                  icon={item.icon}
                  label={item.title}
                  testId={testIdFor(item)}
                />
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-sidebar-border/60 space-y-0.5">
          <SidebarFlatLink
            href="/properties/help-training"
            icon={LifeBuoy}
            label={t("shell.helpTraining")}
            testId="link-properties-help-training"
          />
          {canOpenPersonalSettings && (
            <SidebarFlatLink
              href="/properties/my-settings"
              icon={KeyRound}
              label={t("shell.mySettings")}
              testId="link-properties-my-settings"
            />
          )}
          {isAdmin && (
            <SidebarFlatLink
              href="/properties/settings"
              icon={Settings}
              label={t("shell.settings")}
              testId="link-properties-settings"
            />
          )}
        </div>
      </SidebarContent>

      <ModuleFooter user={user} accent={MODULE_ACCENT.properties} onLogout={onLogout} />
    </Sidebar>
  );
}

function BusinessOsModuleHeader() {
  const { t } = useModuleTranslation(shellCatalog);
  return (
    <ModuleHeader
      icon={Building2}
      label={t("shell.businessOs")}
      tagline={t("shell.propertiesRentals")}
      accent={MODULE_ACCENT.properties}
    />
  );
}
