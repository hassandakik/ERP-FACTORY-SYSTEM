import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { useLocation } from "wouter";
import { useBottomNavHeight } from "@/hooks/use-bottom-nav-height";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { cn } from "@/lib/utils";
import { useNavigationLabel } from "@/components/sidebar/navigationLabel";

export interface ShellMobileTab {
  id: string;
  label: string;
  icon: LucideIcon;
  href: string;
  /** Whether the current path belongs to this tab. */
  isActive: (path: string) => boolean;
}

export const pathUnder = (path: string, ...roots: string[]) =>
  roots.some((root) => path === root || path.startsWith(root + "/"));

/**
 * The phone tab bar shared by the Factory and POS shells: up to four destinations plus More,
 * the same model as the ERP and Properties bottom navigation. Hidden from the sm breakpoint up.
 */
export function ShellMobileBottomNav({
  tabs,
  onMore,
  moreOpen = false,
  testIdPrefix,
  ariaLabel,
}: {
  tabs: ShellMobileTab[];
  onMore: () => void;
  moreOpen?: boolean;
  testIdPrefix: string;
  ariaLabel?: string;
}) {
  const navRef = useBottomNavHeight<HTMLElement>();
  const [currentLocation, navigate] = useLocation();
  const { t } = useApplicationLanguage();
  const navigationLabel = useNavigationLabel();
  const currentPath = currentLocation.split(/[?#]/)[0] || "/";
  const visible = tabs.slice(0, 4);
  const hasPrimaryMatch = visible.some((tab) => tab.isActive(currentPath));
  const buttonClassName =
    "flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-medium transition-colors touch-manipulation";
  const activeClassName = "bg-primary/10 font-semibold text-foreground dark:bg-primary/20";
  const idleClassName = "text-muted-foreground hover:bg-muted/60 hover:text-foreground";

  return (
    <nav
      ref={navRef}
      aria-label={ariaLabel ?? t("mobileNav.ariaLabel")}
      data-testid={`${testIdPrefix}-mobile-bottom-nav`}
      data-shell-mobile-bottom-nav="true"
      className="no-print shrink-0 border-t bg-background/95 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur-sm supports-backdrop-filter:bg-background/90 sm:hidden"
    >
      <div
        className="grid min-h-14 items-stretch px-1"
        style={{ gridTemplateColumns: `repeat(${visible.length + 1}, minmax(0, 1fr))` }}
      >
        {visible.map((tab) => {
          const active = tab.isActive(currentPath);
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigate(tab.href)}
              aria-current={active ? "page" : undefined}
              aria-label={navigationLabel(tab.label)}
              data-testid={`${testIdPrefix}-mobile-nav-${tab.id}`}
              className={cn(buttonClassName, active ? activeClassName : idleClassName)}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="max-w-full truncate">{navigationLabel(tab.label)}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onMore}
          aria-label={t("mobileNav.more")}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          data-testid={`${testIdPrefix}-mobile-nav-more`}
          className={cn(buttonClassName, hasPrimaryMatch && !moreOpen ? idleClassName : activeClassName)}
        >
          <MoreHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t("mobileNav.more")}</span>
        </button>
      </div>
    </nav>
  );
}
