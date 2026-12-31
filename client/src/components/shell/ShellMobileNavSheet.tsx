import { useState } from "react";
import { Link, useLocation } from "wouter";
import type { ComponentType } from "react";
import { translateApprovedInterfaceText } from "@/components/ApplicationInterfaceTranslator";
import { SearchField } from "@/components/ui/search-field";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { searchAny } from "@shared/searchNormalization";
import { cn } from "@/lib/utils";
import { useNavigationLabel } from "@/components/sidebar/navigationLabel";

export interface ShellNavSheetItem {
  title: string;
  url: string;
  icon: ComponentType<{ className?: string }>;
  badge?: number;
}

export interface ShellNavSheetGroup {
  label: string;
  color?: string;
  items: ShellNavSheetItem[];
}

const normalisePath = (href: string) => href.split(/[?#]/)[0] || "/";

/**
 * The phone page menu behind a shell's bottom-navigation More button: every page the tab bar
 * does not show, grouped like the sidebar, with a search field. Shared by Factory and POS.
 */
export function ShellMobileNavSheet({
  groups,
  open,
  onOpenChange,
  testIdPrefix,
}: {
  groups: ShellNavSheetGroup[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  testIdPrefix: string;
}) {
  const [location] = useLocation();
  const [query, setQuery] = useState("");
  const { t, language } = useApplicationLanguage();
  const navigationLabel = useNavigationLabel();

  const needle = query.trim();
  const matches = (text: string) =>
    searchAny(needle, text, navigationLabel(text), translateApprovedInterfaceText(text, language));
  const nonEmpty = groups.filter((group) => group.items.length > 0);
  const filtered = needle
    ? nonEmpty
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => matches(item.title) || matches(group.label)),
        }))
        .filter((group) => group.items.length > 0)
    : nonEmpty;
  const currentPath = normalisePath(location);

  const handleOpenChange = (next: boolean) => {
    if (!next) setQuery("");
    onOpenChange(next);
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="bottom"
        data-testid={`${testIdPrefix}-mobile-nav-sheet`}
        data-i18n-portal=""
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="mx-auto max-h-[calc(var(--erp-visual-viewport-height,var(--app-viewport-height,100dvh))-2.5rem)] flex-nowrap! gap-0 rounded-t-2xl p-0 sm:p-0"
      >
        <div className="flex shrink-0 flex-col flex-nowrap! gap-3 border-b px-4 pb-3 pt-4 text-start">
          <SheetTitle className="pe-10">{t("mobileNav.allPages")}</SheetTitle>
          <SheetDescription className="sr-only">{t("mobileNav.allPagesDescription")}</SheetDescription>
          <SearchField
            value={query}
            onValueChange={setQuery}
            placeholder={t("mobileNav.findPage")}
            aria-label={t("mobileNav.findPage")}
            data-testid={`${testIdPrefix}-mobile-nav-search`}
            className="min-h-11 text-base"
          />
        </div>
        <nav
          aria-label={t("mobileNav.allPages")}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2"
        >
          {filtered.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t("mobileNav.noPages")}</p>
          )}
          {filtered.map((group) => (
            <section key={group.label} className="mb-2">
              <NavGroupHeading group={group} navigationLabel={navigationLabel} />
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = !item.url.includes("?") && currentPath === normalisePath(item.url);
                  return (
                    <li key={item.url}>
                      <Link
                        href={item.url}
                        onClick={() => handleOpenChange(false)}
                        aria-current={active ? "page" : undefined}
                        data-testid={`${testIdPrefix}-mobile-nav-link-${item.url}`}
                        className={cn(
                          "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors touch-manipulation",
                          active ? "bg-primary/10 font-semibold text-primary" : "text-foreground hover:bg-muted/60"
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{navigationLabel(item.title)}</span>
                        {item.badge ? (
                          <span className="rounded-full bg-primary px-2 text-xs font-semibold text-primary-foreground">
                            {item.badge}
                          </span>
                        ) : null}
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

function NavGroupHeading({
  group,
  navigationLabel,
}: {
  group: ShellNavSheetGroup;
  navigationLabel: (title: string) => string;
}) {
  return (
    <h2
      className="flex items-center gap-2 px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
      style={group.color ? { color: group.color } : undefined}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full bg-current"
        style={group.color ? { backgroundColor: group.color } : undefined}
      />
      {navigationLabel(group.label)}
    </h2>
  );
}
