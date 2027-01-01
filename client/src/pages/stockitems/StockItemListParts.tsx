// Small pieces shared by the Stock Items table, grid and phone cards.
import { Package } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

/** The tinted package icon in front of an item's name. */
export function StockItemIcon() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
      <Package className="h-4 w-4" aria-hidden="true" />
    </span>
  );
}

export function StockItemStatusBadge({ active, "data-testid": testId }: { active: boolean; "data-testid"?: string }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <StatusBadge
      status={active ? "active" : "inactive"}
      label={active ? t("stock-items.active") : t("stock-items.inactive2")}
      data-testid={testId}
    />
  );
}
