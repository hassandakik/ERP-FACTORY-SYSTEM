import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { KeyRound, LifeBuoy, Settings } from "lucide-react";
import { useApprovedInterfaceTextTranslator } from "@/hooks/useApprovedInterfaceTextTranslator";
import { SearchField } from "@/components/ui/search-field";
import { searchAny } from "@shared/searchNormalization";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  PROPERTIES_PINNED_DEFAULTS,
  PROPERTIES_UTILITY_ITEMS,
  getPropertiesVisibleNavSections,
} from "@/components/PropertiesSidebar";
import { usePropertiesPrimaryDestinations } from "@/components/PropertiesMobileBottomNav";
import { NAV_COLOR, type NavItem } from "@/components/sidebar/sidebarPrimitives";
import { useCompany } from "@/contexts/CompanyContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import type { ShellUser } from "@/app/shellUser";
import { canNavigateProperties, canUsePropertiesCapability } from "@/properties/config/propertiesNavigation";
import { cn } from "@/lib/utils";

interface PhoneNavGroup {
  label: string;
  color: string;
  items: NavItem[];
}

/** Pages that stay in the More menu even when a bottom tab also leads to them. */
const ALWAYS_LISTED = new Set(["/properties/stock"]);

const normalisePath =(href: string) => href.split(/[?#]/)[0] || "/";

/**
 * The Properties phone page menu behind the bottom navigation's More button, built like the ERP
 * one: every page the bottom navigation does not already show, grouped like the sidebar.
 */
export function PropertiesMobileNavSheet({
  user,
  open,
  onOpenChange,
}: {
  user?: ShellUser;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [location] = useLocation();
  const [query, setQuery] = useState("");
  const { t, language } = useApplicationLanguage();
  const translateInterfaceText = useApprovedInterfaceTextTranslator(language);
  const { selectedCompany } = useCompany();
  const primary = usePropertiesPrimaryDestinations(user);
  const isDeveloper = canUsePropertiesCapability("developer", user, selectedCompany);
  const canUseInventory = canUsePropertiesCapability("inventory", user, selectedCompany);
  const isAdmin = canUsePropertiesCapability("admin", user, selectedCompany);
  const canOpenPersonalSettings = canUsePropertiesCapability("personal", user, selectedCompany);

  const groups = useMemo<PhoneNavGroup[]>(() => {
    const primaryHrefs = new Set(primary.map((section) => section.href));
    const seen = new Set<string>();
    const keep = (item: NavItem) => {
      // Stock is listed by name even though the Inventory tab also opens it: users look for it
      // under "Stock" in More, not behind the Inventory label.
      if (seen.has(item.url) || (primaryHrefs.has(item.url) && !ALWAYS_LISTED.has(item.url))) return false;
      if (!canNavigateProperties(item.url, user, selectedCompany)) return false;
      seen.add(item.url);
      return true;
    };
    const result: PhoneNavGroup[] = [
      { label: "Workspace", color: NAV_COLOR.pinned, items: PROPERTIES_PINNED_DEFAULTS.filter(keep) },
      ...getPropertiesVisibleNavSections(isDeveloper, canUseInventory).map((section) => ({
        label: section.label,
        color: section.color,
        items: section.items.filter(keep),
      })),
      { label: "Tools", color: NAV_COLOR.utility, items: PROPERTIES_UTILITY_ITEMS.filter(keep) },
    ];
    const account: NavItem[] = [{ title: "Help & Training", url: "/properties/help-training", icon: LifeBuoy }];
    if (canOpenPersonalSettings) account.push({ title: "My Settings", url: "/properties/my-settings", icon: KeyRound });
    if (isAdmin) account.push({ title: "Settings", url: "/properties/settings", icon: Settings });
    result.push({ label: "Settings", color: NAV_COLOR.utility, items: account });
    return result.filter((group) => group.items.length > 0);
  }, [primary, user, selectedCompany, isDeveloper, canUseInventory, isAdmin, canOpenPersonalSettings]);

  const needle = query.trim();
  const matches = (text: string) => searchAny(needle, text, translateInterfaceText(text));
  const filtered = needle
    ? groups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => matches(item.title) || matches(group.label)),
        }))
        .filter((group) => group.items.length > 0)
    : groups;
  const currentPath = normalisePath(location);

  const handleOpenChange = (next: boolean) => {
    if (!next) setQuery("");
    onOpenChange(next);
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="bottom"
        data-testid="properties-mobile-nav-sheet"
        data-i18n-portal=""
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="mx-auto max-h-[calc(var(--erp-visual-viewport-height,var(--app-viewport-height))-2.5rem)] flex-nowrap! gap-0 rounded-t-2xl p-0 sm:p-0"
      >
        <div className="flex shrink-0 flex-col flex-nowrap! gap-3 border-b px-4 pb-3 pt-4 text-start">
          <SheetTitle className="pe-10">{t("mobileNav.allPages")}</SheetTitle>
          <SheetDescription className="sr-only">{t("mobileNav.allPagesDescription")}</SheetDescription>
          <SearchField
            value={query}
            onValueChange={setQuery}
            placeholder={t("mobileNav.findPage")}
            aria-label={t("mobileNav.findPage")}
            data-testid="properties-mobile-nav-search"
            className="min-h-11 text-base"
          />
        </div>
        <nav
          aria-label={t("mobileNav.allPages")}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-[max(1rem,var(--safe-area-bottom))] pt-2"
        >
          {filtered.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t("mobileNav.noPages")}</p>
          )}
          {filtered.map((group) => (
            <section key={group.label} className="mb-2">
              <h2
                className="flex items-center gap-2 px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide"
                style={{ color: group.color }}
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: group.color }} />
                {group.label}
              </h2>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = currentPath === normalisePath(item.url);
                  return (
                    <li key={item.url}>
                      <Link
                        href={item.url}
                        onClick={() => handleOpenChange(false)}
                        aria-current={active ? "page" : undefined}
                        data-testid={`properties-mobile-nav-link-${item.url}`}
                        className={cn(
                          "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors touch-manipulation",
                          active ? "bg-primary/10 font-semibold text-primary" : "text-foreground hover:bg-muted/60"
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{item.title}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
