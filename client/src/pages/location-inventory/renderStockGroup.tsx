import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CombinedStockViewProps } from "./CombinedStockViewTypes";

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
      <SelectTrigger className="w-full sm:w-48" aria-label="Stock Group" data-testid="select-all-stock-group">
        <SelectValue placeholder="All Groups" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all__">All Groups</SelectItem>
        {allInventoryGroups.map((g) => (
          <SelectItem key={String(g.id)} value={g.id === null ? "null" : String(g.id)}>
            {g.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
