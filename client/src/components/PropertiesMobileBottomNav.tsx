import { Building2, MoreHorizontal, Package, Ship, Wallet, type LucideIcon } from "lucide-react";
import { useLocation } from "wouter";
import { useBottomNavHeight } from "@/hooks/use-bottom-nav-height";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useCompany } from "@/contexts/CompanyContext";
import type { ShellUser } from "@/app/shellUser";
import { canNavigateProperties } from "@/properties/config/propertiesNavigation";

interface PropertiesMobileBottomNavProps {
  user?: ShellUser;
  onMore: () => void;
  /** True while the More page menu is open. */
  moreOpen?: boolean;
}

interface MobileSection {
  id: string;
  label: (t: ReturnType<typeof useApplicationLanguage>["t"]) => string;
  icon: LucideIcon;
  /** First reachable destination wins. */
  destinations: string[];
  isActive: (path: string) => boolean;
}

const under = (path: string, ...roots: string[]) => roots.some((root) => path === root || path.startsWith(root + "/"));

/** Same tab bar as the ERP phone layout, pointing at the Properties pages. */
const mobileSections: MobileSection[] = [
  {
    id: "tracking",
    label: (t) => t("mobileNav.tracking"),
    icon: Ship,
    destinations: ["/properties/tracking"],
    isActive: (path) => under(path, "/properties/tracking"),
  },
  {
    id: "inventory",
    label: (t) => t("mobileNav.inventory"),
    icon: Package,
    destinations: ["/properties/stock", "/properties/containers"],
    isActive: (path) =>
      under(
        path,
        "/properties/stock",
        "/properties/stock-query",
        "/properties/containers",
        "/properties/po-import",
        "/properties/suppliers",
        "/properties/offloads",
        "/properties/purchase-orders"
      ),
  },
  {
    id: "rentals",
    label: () => "Rentals",
    icon: Building2,
    destinations: ["/properties/rentals"],
    isActive: (path) => under(path, "/properties/rentals", "/properties/create"),
  },
  {
    id: "accounts",
    label: (t) => t("mobileNav.accounts"),
    icon: Wallet,
    destinations: ["/properties/accounts"],
    isActive: (path) =>
      under(
        path,
        "/properties/accounts",
        "/properties/daybook",
        "/properties/transaction-journal",
        "/properties/vouchers",
        "/properties/voucher-detail",
        "/properties/agents",
        "/properties/global-ledger",
        "/properties/dashboard",
        "/properties/ledger-monthly",
        "/properties/ledger-vouchers"
      ),
  },
];

export function usePropertiesPrimaryDestinations(user?: ShellUser) {
  const { selectedCompany } = useCompany();
  return mobileSections.flatMap((section) => {
    const href = section.destinations.find((path) => canNavigateProperties(path, user, selectedCompany));
    return href ? [{ ...section, href }] : [];
  });
}

export function PropertiesMobileBottomNav({ user, onMore, moreOpen = false }: PropertiesMobileBottomNavProps) {
  const navRef = useBottomNavHeight<HTMLElement>();
  const [currentLocation, navigate] = useLocation();
  const { t } = useApplicationLanguage();
  const currentPath = currentLocation.split("?")[0] || "/";
  const visibleSections = usePropertiesPrimaryDestinations(user);
  const hasPrimaryMatch = visibleSections.some((section) => section.isActive(currentPath));
  const buttonClassName =
    "flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-medium transition-colors touch-manipulation";

  // No safe-area padding here: on phones #root already pads safe-area-inset-bottom
  // (styles/foundation/index-mobile-responsive.css), and this nav sits inside it.
  return (
    <nav
      ref={navRef}
      aria-label={t("mobileNav.ariaLabel")}
      data-testid="properties-mobile-bottom-nav"
      className="no-print shrink-0 border-t bg-background/95 pb-1 backdrop-blur-sm supports-backdrop-filter:bg-background/90 sm:hidden"
    >
      <div
        className="grid min-h-14 items-stretch px-1"
        style={{ gridTemplateColumns: `repeat(${visibleSections.length + 1}, minmax(0, 1fr))` }}
      >
        {visibleSections.map((section) => {
          const active = section.isActive(currentPath);
          const Icon = section.icon;
          const label = section.label(t);
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => navigate(section.href)}
              aria-current={active ? "page" : undefined}
              aria-label={label}
              data-testid={`properties-mobile-nav-${section.id}`}
              className={`${buttonClassName} ${
                active
                  ? "bg-primary/10 text-primary dark:bg-primary/20 dark:text-foreground"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="max-w-full truncate">{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onMore}
          aria-label={t("mobileNav.more")}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          data-testid="properties-mobile-nav-more"
          className={`${buttonClassName} ${
            hasPrimaryMatch && !moreOpen
              ? "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              : "bg-primary/10 text-primary dark:bg-primary/20 dark:text-foreground"
          }`}
        >
          <MoreHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t("mobileNav.more")}</span>
        </button>
      </div>
    </nav>
  );
}
