import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { PillTabButton, TabsList } from "@/components/ui/tabs";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

interface NavItem {
  key: string;
  label: string;
  icon: LucideIcon;
}

interface NavGroup {
  label: string;
  color: string;
  items: NavItem[];
}

interface VoucherTabNavProps {
  visibleSidebarGroups: NavGroup[];
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

/**
 * Phone voucher-type selector. Seven types do not fit a phone row (four were off-screen in the
 * old scrolling strip), so the current type is one full-width control that opens a grouped
 * sheet of every type the user may use. Tablet and desktop show a row of tabs.
 */
export function VoucherMobileTabs({ visibleSidebarGroups, activeTab, setActiveTab }: VoucherTabNavProps) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const [open, setOpen] = useState(false);
  const activeGroup = visibleSidebarGroups.find((group) => group.items.some((item) => item.key === activeTab));
  const active = activeGroup?.items.find((item) => item.key === activeTab);
  const ActiveIcon = active?.icon;

  return (
    <div className="sm:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <button
            type="button"
            className="flex min-h-12 w-full items-center gap-3 rounded-xl border bg-card px-3 text-start"
            data-testid="button-voucher-type-select"
          >
            {ActiveIcon && (
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                style={
                  activeGroup ? { backgroundColor: `${activeGroup.color}22`, color: activeGroup.color } : undefined
                }
              >
                <ActiveIcon className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {t("vouchers.voucherType")}
              </span>
              <span className="block truncate text-sm font-semibold">{active?.label}</span>
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </SheetTrigger>
        <SheetContent
          side="bottom"
          data-i18n-portal=""
          className="mx-auto max-h-[calc(var(--erp-visual-viewport-height,var(--app-viewport-height))-2.5rem)] flex-nowrap! gap-0 rounded-t-2xl p-0"
          data-testid="sheet-voucher-types"
        >
          <div className="border-b px-4 pb-3 pt-4">
            <SheetTitle className="pe-10">{t("vouchers.voucherType")}</SheetTitle>
            <SheetDescription className="sr-only">{t("vouchers.chooseTheVoucherTo")}</SheetDescription>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-[max(1rem,var(--safe-area-bottom))] pt-2">
            {visibleSidebarGroups.map((group) => (
              <section key={group.label} className="mb-2">
                <VoucherGroupHeading group={group} />
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.key);
                        setOpen(false);
                      }}
                      aria-current={isActive ? "true" : undefined}
                      data-testid={`tab-mobile-${item.key}`}
                      className={cn(
                        "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-start text-sm",
                        isActive ? "bg-primary/10 font-semibold text-primary" : "hover:bg-muted/60"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="flex-1">{item.label}</span>
                      {isActive && <Check className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  );
                })}
              </section>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function VoucherGroupHeading({ group }: { group: NavGroup }) {
  return (
    <h2
      className="flex items-center gap-2 px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide"
      style={{ color: group.color }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: group.color }} />
      {group.label}
    </h2>
  );
}

/** Tablet and desktop: every voucher type as one row of tabs above the form. */
export function VoucherDesktopNav({ visibleSidebarGroups, activeTab, setActiveTab }: VoucherTabNavProps) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="hidden sm:block">
      <TabsList aria-label={t("vouchers.voucherTypes")}>
        {visibleSidebarGroups
          .flatMap((group) => group.items)
          .map((item) => (
            <PillTabButton
              key={item.key}
              selected={activeTab === item.key}
              onClick={() => setActiveTab(item.key)}
              data-testid={`tab-${item.key}`}
            >
              {item.label}
            </PillTabButton>
          ))}
      </TabsList>
    </div>
  );
}
