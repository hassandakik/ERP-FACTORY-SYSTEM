import { Suspense, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { ShellMobileBottomNav, type ShellMobileTab } from "@/components/shell/ShellMobileBottomNav";
import type { ShellNavSheetGroup } from "@/components/shell/ShellMobileNavSheet";
import { lazyRetry } from "@/lib/lazyRetry";
import { usePosNavigationItems } from "./usePosNavigationItems";
import type { ShellUser } from "./shellUser";

// Keep the translated search sheet out of the authenticated shell's startup bundle.
const ShellMobileNavSheet = lazyRetry(() =>
  import("@/components/shell/ShellMobileNavSheet").then((module) => ({ default: module.ShellMobileNavSheet }))
);

/** Tabs shown in the POS phone bar: the pages cashiers open most. Every other page sits behind More. */
const POS_TAB_IDS = [
  "button-pos-tab",
  "button-inventory-tab",
  "button-transfer-orders-tab",
  "button-pos-containers-tab",
];

const TAB_LABELS: Record<string, string> = {
  "button-pos-tab": "Sale",
  "button-pos-containers-tab": "Containers",
};

/**
 * POS phone navigation: Sale, Inventory, Orders and Containers in a bottom tab bar, and a More
 * sheet with the rest of the POS sidebar. Built from `usePosNavigationItems`, so what a POS user
 * can open is unchanged.
 */
export function PosMobileNav({
  user,
  posImportEnabled,
  chatUnread,
}: {
  user: ShellUser;
  posImportEnabled: boolean;
  chatUnread: { count: number } | undefined;
}) {
  const [open, setOpen] = useState(false);
  const { selectedCompany } = useCompany();
  const items = usePosNavigationItems({
    user,
    posImportEnabled,
    chatUnread,
    companyType: selectedCompany?.companyType,
  });

  const tabItems = POS_TAB_IDS.flatMap((id) => items.filter((item) => item.testId === id));
  const tabs: ShellMobileTab[] = tabItems.map((item) => ({
    id: item.testId.replace(/^button-/, "").replace(/-tab$/, ""),
    label: TAB_LABELS[item.testId] ?? item.label,
    icon: item.icon as LucideIcon,
    href: item.path,
    // usePosNavigationItems already knows which page is open, including its sub-routes.
    isActive: () => item.active,
  }));
  const rest = items.filter((item) => !tabItems.includes(item));
  const groups: ShellNavSheetGroup[] = [
    {
      label: "Point of Sale",
      items: rest
        .filter((item) => item.group === "primary")
        .map((item) => ({ title: item.label, url: item.path, icon: item.icon, badge: item.badge })),
    },
    {
      label: "Tools",
      items: rest
        .filter((item) => item.group === "tools")
        .map((item) => ({ title: item.label, url: item.path, icon: item.icon, badge: item.badge })),
    },
  ];

  return (
    <>
      <ShellMobileBottomNav tabs={tabs} onMore={() => setOpen(true)} moreOpen={open} testIdPrefix="pos" />
      {open && (
        <Suspense fallback={null}>
          <ShellMobileNavSheet groups={groups} open={open} onOpenChange={setOpen} testIdPrefix="pos" />
        </Suspense>
      )}
    </>
  );
}
