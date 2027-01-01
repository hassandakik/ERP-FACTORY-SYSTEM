import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { DraftHeader } from "./mhd/MhdDraftEditor";
import { SoldHeader } from "./mhd/MhdSales";
import type { ReactNode } from "react";
import { locationItemFields, type LocationItemField } from "./locationItemHeaders";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export type RenderItemColumnHeader = (field: LocationItemField, surface: "desktop" | "mobile") => ReactNode;

export function LocationInventoryItemMobileHeaders({ render }: { render: RenderItemColumnHeader }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <PhoneFilterRow className="border-b p-2" aria-label={t("location-inventory.locationItemColumnFilters")}>
      {locationItemFields.map((field) => (
        <span key={field}>{render(field, "mobile")}</span>
      ))}
    </PhoneFilterRow>
  );
}

export function LocationInventoryItemTableHead({
  showMovement,
  canViewCost,
  renderColumnHeader,
}: {
  showMovement: boolean;
  canViewCost: boolean;
  renderColumnHeader?: RenderItemColumnHeader;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <thead className="sticky top-0 z-10 bg-violet-50 dark:bg-violet-950">
      <tr className="h-11 border-b border-violet-200/60 text-muted-foreground dark:border-violet-400/20">
        <th className="text-start px-3 font-medium">
          {renderColumnHeader?.("item", "desktop") ?? t("location-inventory.item")}
        </th>
        {showMovement ? (
          <>
            <th className="text-start px-3 font-medium">{t("location-inventory.category")}</th>
            <th className="text-end px-3 font-medium">{t("location-inventory.openingBl")}</th>
            <th className="text-end px-3 font-medium">{t("location-inventory.closingBl")}</th>
            <th className="text-end px-3 font-medium">{t("location-inventory.movement")}</th>
          </>
        ) : (
          <>
            <th className="text-start px-3 font-medium">
              {renderColumnHeader?.("category", "desktop") ?? t("location-inventory.category")}
            </th>
            <th className={`text-end px-3 font-medium ${canViewCost ? "" : "pe-6"}`}>
              {renderColumnHeader?.("quantity", "desktop") ?? t("location-inventory.quantity")}
            </th>
          </>
        )}
        {canViewCost && (
          <>
            <th className="text-end px-3 font-medium">{t("location-inventory.avgRate")}</th>
            <th className="text-end px-3 pe-6 font-medium">{t("location-inventory.totalValue2")}</th>
          </>
        )}
        <SoldHeader />
        <DraftHeader />
      </tr>
    </thead>
  );
}
