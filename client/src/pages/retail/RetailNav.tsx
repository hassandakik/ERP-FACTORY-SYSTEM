import { useLocation } from "wouter";
import { Boxes } from "lucide-react";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";

/** Retail uses inventory as its only stock workspace; intake is handled by supplier-credit import. */
export const RETAIL_NAV_LINKS = [
  {
    href: "/retail/inventory",
    get label() {
      return retailText("retail.inventory");
    },
    icon: Boxes,
  },
] as const;

/** Compact, scrollable switcher between the retail fashion workspaces (phone friendly). */
export function RetailNav() {
  const { t } = useModuleTranslation(retailCatalog);

  const [location, navigate] = useLocation();
  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto pb-1" aria-label={t("retail.retailNav.retail")}>
      {RETAIL_NAV_LINKS.map(({ href, label, icon: Icon }) => {
        const active = location === href || (href === "/retail/inventory" && location.startsWith("/retail/products/"));
        return (
          <button
            key={href}
            type="button"
            onClick={() => navigate(href)}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition",
              active ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
