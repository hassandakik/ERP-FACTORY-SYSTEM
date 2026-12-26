import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CombinedStockViewProps } from "./CombinedStockViewTypes";
import { locationInventoryText, LocationInventoryMessage } from "@/i18n/catalog/location-inventory";

export function renderStockGroup(
  allStockGroupFilter: string,
  setAllStockGroupFilter: (s: string) => void,
  allInventoryGroups: CombinedStockViewProps["allInventoryGroups"]
) {
  return (
    <Select
      value={allStockGroupFilter || "__all__"}
      onValueChange={(v) => setAllStockGroupFilter(v === "__all__" ? "" : v)}
    >
      <SelectTrigger
        className="w-full sm:w-48"
        aria-label={locationInventoryText("location-inventory.stockGroup2")}
        data-testid="select-all-stock-group"
      >
        <SelectValue placeholder={locationInventoryText("location-inventory.allGroups")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all__">
          <LocationInventoryMessage k="location-inventory.allGroups" />
        </SelectItem>
        {allInventoryGroups.map((g) => (
          <SelectItem key={String(g.id)} value={g.id === null ? "null" : String(g.id)}>
            {g.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
