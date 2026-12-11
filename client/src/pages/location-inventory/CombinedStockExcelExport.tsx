import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { buildCombinedStockExport } from "./combinedStockExport";
import type { CombinedStockRow, InventoryGroupOption, InventoryLocationOption } from "./locationInventoryTypes";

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
  const currency = useCurrencyContext();
  const { columns, footer, currencyCode } = buildCombinedStockExport(
    rows,
    visibleLocations,
    uniqueCategories.length > 0,
    hideCost,
    currency
  );
  const filters = [
    ...(headerFilterActive ? [{ label: "Column filters / sort", value: "Applied to these rows" }] : []),
    { label: "Search", value: search || "All Items" },
    {
      label: "Group",
      value: groupFilter
        ? (groups.find((group) => String(group.id) === groupFilter)?.name ?? groupFilter)
        : "All Groups",
    },
    { label: "Location", value: locationFilter || "All Locations" },
    {
      label: "Categories",
      value:
        categoryFilter.length > 0
          ? categoryFilter
              .map((id) =>
                id === "none" ? "No Category" : (uniqueCategories.find((c) => String(c.id) === id)?.name ?? id)
              )
              .join(", ")
          : "All Categories",
    },
  ];

  return (
    <RowsExportMenu
      title="Location Inventory"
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
