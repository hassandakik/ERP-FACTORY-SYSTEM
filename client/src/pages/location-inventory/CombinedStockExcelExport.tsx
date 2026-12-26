import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { buildCombinedStockExport } from "./combinedStockExport";
import type { CombinedStockRow, InventoryGroupOption, InventoryLocationOption } from "./locationInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

interface CombinedStockExcelExportProps {
  rows: CombinedStockRow[];
  visibleLocations: InventoryLocationOption[];
  uniqueCategories: { id: number; name: string }[];
  groups: InventoryGroupOption[];
  search: string;
  groupFilter: string;
  locationFilter: string;
  categoryFilter: string[];
  headerFilterActive: boolean;
  hideCost: boolean;
  disabled: boolean;
}

export function CombinedStockExcelExport({
  rows,
  visibleLocations,
  uniqueCategories,
  groups,
  search,
  groupFilter,
  locationFilter,
  categoryFilter,
  headerFilterActive,
  hideCost,
  disabled,
}: CombinedStockExcelExportProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const currency = useCurrencyContext();
  const { columns, footer, currencyCode } = buildCombinedStockExport(
    rows,
    visibleLocations,
    uniqueCategories.length > 0,
    hideCost,
    currency
  );
  const filters = [
    ...(headerFilterActive
      ? [{ label: t("location-inventory.columnFiltersSort"), value: t("location-inventory.appliedToTheseRows") }]
      : []),
    { label: t("location-inventory.search"), value: search || t("location-inventory.allItems") },
    {
      label: t("location-inventory.group"),
      value: groupFilter
        ? (groups.find((group) => String(group.id) === groupFilter)?.name ?? groupFilter)
        : t("location-inventory.allGroups"),
    },
    { label: t("location-inventory.location"), value: locationFilter || t("location-inventory.allLocations") },
    {
      label: t("location-inventory.categories2"),
      value:
        categoryFilter.length > 0
          ? categoryFilter
              .map((id) =>
                id === "none"
                  ? t("location-inventory.noCategory")
                  : (uniqueCategories.find((c) => String(c.id) === id)?.name ?? id)
              )
              .join(", ")
          : t("location-inventory.allCategories"),
    },
  ];

  return (
    <RowsExportMenu
      title={t("location-inventory.locationInventory")}
      rows={rows}
      columns={columns}
      footer={footer}
      filters={filters}
      currencyCode={hideCost ? undefined : currencyCode}
      resource="erp.inventory"
      disabled={disabled}
      size="default"
      className="w-full sm:w-auto"
      data-testid="button-export-location-inventory"
    />
  );
}
