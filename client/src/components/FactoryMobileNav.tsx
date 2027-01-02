import { Suspense, useMemo, useState } from "react";
import {
  BookOpen,
  FileText,
  History,
  KeyRound,
  Landmark,
  MessageCircle,
  ScanLine,
  Settings,
  TableProperties,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { FACTORY_PINNED_PAGES } from "@/app/factoryAccessRegistry";
import { dailyMenuSections } from "@/components/sidebar/dailyMenu";
import { QUICK_ENTRY_LABEL, quickEntryItems } from "@/components/sidebar/quickEntry";
import { NAV_COLOR } from "@/components/sidebar/sidebarPrimitives";
import { ShellMobileBottomNav, pathUnder, type ShellMobileTab } from "@/components/shell/ShellMobileBottomNav";
import type { ShellNavSheetGroup, ShellNavSheetItem } from "@/components/shell/ShellMobileNavSheet";
import { lazyRetry } from "@/lib/lazyRetry";
import { FACTORY_NAV_ICONS, useFactoryVisibleSections, type FactorySidebarUser } from "./useFactoryVisibleSections";

// Keep the translated search sheet out of the authenticated shell's startup bundle.
const ShellMobileNavSheet = lazyRetry(() =>
  import("@/components/shell/ShellMobileNavSheet").then((module) => ({ default: module.ShellMobileNavSheet }))
);

interface FactoryTabDefinition {
  id: string;
  label: (t: ReturnType<typeof useApplicationLanguage>["t"]) => string;
  icon: LucideIcon;
  /** First page the user may open wins. */
  destinations: string[];
  roots: string[];
}

/** The four floor destinations: production entry, bales, sales and loading, accounts. */
const FACTORY_TABS: FactoryTabDefinition[] = [
  {
    id: "production",
    label: () => "Production",
    icon: ScanLine,
    destinations: ["/factory/stock-entry", "/factory/production-report", "/factory/raw-materials"],
    roots: [
      "/factory/stock-entry",
      "/factory/production-report",
      "/factory/raw-materials",
      "/factory/raw-stock",
      "/factory/monthly-production-matrix",
      "/factory/sheets-sacks",
    ],
  },
  {
    id: "bales",
    label: () => "Bales",
    icon: History,
    destinations: ["/factory/bales-hub", "/factory/stock-query", "/factory/location-inventory"],
    roots: [
      "/factory/bales-hub",
      "/factory/bales",
      "/factory/master-bales",
      "/factory/stock-query",
      "/factory/location-inventory",
      "/factory/stock-allocation-v5",
    ],
  },
  {
    id: "loadings",
    label: () => "Loadings",
    icon: Truck,
    destinations: ["/factory/invoicing", "/factory/containers-hub", "/factory/pos"],
    roots: [
      "/factory/invoicing",
      "/factory/invoices",
      "/factory/loadings",
      "/factory/loading-dispatch",
      "/factory/sales",
      "/factory/customer-loading",
      "/factory/containers-hub",
      "/factory/pos",
      "/factory/waste-dispatch",
    ],
  },
  {
    id: "accounts",
    label: (t) => t("mobileNav.accounts"),
    icon: Landmark,
    destinations: ["/factory/daybook", "/factory/accounts", "/factory/agents", "/factory/vouchers"],
    roots: [
      "/factory/daybook",
      "/factory/accounts",
      "/factory/agents",
      "/factory/vouchers",
      "/factory/parties",
      "/factory/contacts",
      "/factory/cost-centers",
    ],
  },
];

/**
 * Factory phone navigation: a bottom tab bar with the floor destinations the user may open and a
 * More sheet listing every other sidebar page, using the sidebar's own visibility rules.
 */
export function FactoryMobileNav({ user }: { user?: FactorySidebarUser }) {
  const [open, setOpen] = useState(false);
  const { t } = useApplicationLanguage();
  const { sections, isPinnedVisible, isAdmin, isDeveloper, hiddenTabFields, seesAllTabs } =
    useFactoryVisibleSections(user);

  const tabs = useMemo<ShellMobileTab[]>(
    () =>
      FACTORY_TABS.flatMap((tab) => {
        const href = tab.destinations.find((url) => isPinnedVisible({ url }));
        if (!href) return [];
        return [
          {
            id: tab.id,
            label: tab.label(t),
            icon: tab.icon,
            href,
            isActive: (path: string) => pathUnder(path, ...tab.roots),
          },
        ];
      }),
    [t, isPinnedVisible]
  );

  const groups = useMemo<ShellNavSheetGroup[]>(() => {
    const tabHrefs = new Set(tabs.map((tab) => tab.href));
    const seen = new Set<string>();
    const keep = (item: ShellNavSheetItem) => {
      if (seen.has(item.url) || tabHrefs.has(item.url)) return false;
      seen.add(item.url);
      return true;
    };
    const pinned: ShellNavSheetItem[] = FACTORY_PINNED_PAGES.filter((page) => isPinnedVisible({ url: page.route })).map(
      (page) => ({ title: page.label, url: page.route, icon: FACTORY_NAV_ICONS[page.key] ?? FileText })
    );
    const tools: ShellNavSheetItem[] = [{ title: "Help & Training", url: "/factory/help-training", icon: BookOpen }];
    if (isPinnedVisible({ url: "/factory/accounting/toolbox" })) {
      tools.push({ title: "Accounting Toolbox", url: "/factory/accounting/toolbox", icon: FileText });
    }
    if (isDeveloper) {
      tools.push(
        { title: "Spreadsheet", url: "/factory/spreadsheet", icon: TableProperties },
        { title: "Chat", url: "/factory/chat", icon: MessageCircle }
      );
    }
    if (!["Admin", "Developer", "ERP Tester"].includes(user?.role ?? "")) {
      tools.push({ title: "My Settings", url: "/my-settings", icon: KeyRound });
    }
    if (isAdmin || isDeveloper) tools.push({ title: "Settings", url: "/factory/settings", icon: Settings });
    if (isDeveloper) tools.push({ title: "Intel Settings", url: "/factory/intelligence/settings", icon: Settings });

    const entries = quickEntryItems("factory", user?.role, isPinnedVisible, seesAllTabs ? [] : hiddenTabFields);
    return [
      { label: QUICK_ENTRY_LABEL, color: NAV_COLOR.pinned, items: entries },
      { label: "Workspace", color: NAV_COLOR.pinned, items: pinned.filter(keep) },
      ...dailyMenuSections(sections, user?.role).map((section) => ({
        label: section.label,
        color: section.color,
        items: section.items.map((item) => ({ title: item.title, url: item.url, icon: item.icon })).filter(keep),
      })),
      { label: "Tools", color: NAV_COLOR.utility, items: tools.filter(keep) },
    ];
  }, [tabs, sections, isAdmin, isDeveloper, user?.role, isPinnedVisible, hiddenTabFields, seesAllTabs]);

  return (
    <>
      <ShellMobileBottomNav tabs={tabs} onMore={() => setOpen(true)} moreOpen={open} testIdPrefix="factory" />
      {open && (
        <Suspense fallback={null}>
          <ShellMobileNavSheet groups={groups} open={open} onOpenChange={setOpen} testIdPrefix="factory" />
        </Suspense>
      )}
    </>
  );
}
