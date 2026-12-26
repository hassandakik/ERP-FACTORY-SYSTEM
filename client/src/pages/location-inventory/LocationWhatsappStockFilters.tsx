// Extracted from ./LocationWhatsappScheduleDialogView.tsx
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type LookupRow } from "./scheduleStatus";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function LocationWhatsappStockFilters({
  stockGroupId,
  setStockGroupId,
  stockGroupsQuery,
  categoryId,
  setCategoryId,
  categoriesQuery,
}: {
  stockGroupId: string;
  setStockGroupId: Dispatch<SetStateAction<string>>;
  stockGroupsQuery: UseQueryResult<LookupRow[], Error>;
  categoryId: string;
  setCategoryId: Dispatch<SetStateAction<string>>;
  categoriesQuery: UseQueryResult<LookupRow[], Error>;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label>{t("location-inventory.stockGroupFilter")}</Label>
        <Select value={stockGroupId} onValueChange={setStockGroupId}>
          <SelectTrigger
            aria-label={t("location-inventory.stockGroupFilter")}
            data-testid="select-location-stock-group-filter"
          >
            <SelectValue placeholder={t("location-inventory.allStockGroups2")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("location-inventory.allStockGroups2")}</SelectItem>
            {(stockGroupsQuery.data ?? [])
              .filter((row) => row.active !== false)
              .map((row) => (
                <SelectItem key={row.id} value={String(row.id)}>
                  {row.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label>{t("location-inventory.categoryFilter")}</Label>
        <Select value={categoryId} onValueChange={setCategoryId}>
          <SelectTrigger
            aria-label={t("location-inventory.categoryFilter")}
            data-testid="select-location-stock-category-filter"
          >
            <SelectValue placeholder={t("location-inventory.allCategories3")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("location-inventory.allCategories3")}</SelectItem>
            {(categoriesQuery.data ?? [])
              .filter((row) => row.active !== false)
              .map((row) => (
                <SelectItem key={row.id} value={String(row.id)}>
                  {row.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
