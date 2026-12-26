import { erpEndpoints } from "@/lib/api/erpEndpoints";
// Extracted from ./RetailStockCountCardSection.tsx
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useRetailStockCountState } from "./useRetailStockCountState";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function RetailStockCountSection3({
  createMutation,
  includeAllVariants,
  locationId,
  locations,
  recordChanges,
  setIncludeAllVariants,
  setLocationId,
}: Pick<
  ReturnType<typeof useRetailStockCountState>,
  | "createMutation"
  | "includeAllVariants"
  | "locationId"
  | "locations"
  | "recordChanges"
  | "setIncludeAllVariants"
  | "setLocationId"
>) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-4 shadow-xs">
      <div className="w-56">
        <Label htmlFor="stock-count-location">{t("retail.retailStockCountCardSection.location")}</Label>
        <Select
          value={locationId === "" ? "__none__" : String(locationId)}
          onValueChange={(v) => setLocationId(v !== "__none__" ? Number(v) : "")}
        >
          <SelectTrigger
            id="stock-count-location"
            className="mt-1 h-10 w-full text-sm"
            data-testid="stock-count-location"
          >
            <SelectValue placeholder={t("retail.retailStockCountCardSection.selectLocation")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">{t("retail.retailStockCountCardSection.selectLocation")}</SelectItem>
            {locations.map((location) => (
              <SelectItem key={location.id} value={String(location.id)}>
                {location.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <label className="flex h-10 items-center gap-2 rounded-md border px-3 text-sm">
        <input
          type="checkbox"
          checked={includeAllVariants}
          onChange={(event) => setIncludeAllVariants(event.target.checked)}
          data-testid="stock-count-all-variants"
        />
        {t("retail.retailStockCountCardSection.includeVariantsWithNoStockHere")}
      </label>
      {recordChanges.canCreate("POST", erpEndpoints.stockCounts) && (
        <Button
          disabled={!locationId || createMutation.isPending}
          onClick={() => createMutation.mutate()}
          data-testid="stock-count-create"
        >
          <Play className="me-1 h-4 w-4" /> {createMutation.isPending ? t("retail.creating") : t("retail.newCount")}
        </Button>
      )}
    </div>
  );
}
