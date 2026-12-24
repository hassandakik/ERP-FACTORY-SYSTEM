import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { label, type LocationOption } from "./useFactoryStockQueryWorkspaceState";

/**
 * The Location filter of the Factory stock query report. Archived locations
 * are left out unless "Show archived" is ticked, or one is already selected
 * (from a saved link), so the list only offers places still in use.
 */
export function StockQueryLocationFilter({
  locations,
  value,
  onChange,
}: {
  locations: LocationOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [showArchived, setShowArchived] = useState(false);
  const archivedCount = locations.filter((l) => l.active === false).length;
  const shown = locations.filter((l) => l.active !== false || showArchived || String(l.id) === value);
  return (
    <div className="space-y-1">
      <label>
        <span className={label}>Location</span>
        <Select value={value || "__all__"} onValueChange={(v) => onChange(v === "__all__" ? "" : v)}>
          <SelectTrigger className="h-10 w-full min-w-0 rounded-lg shadow-sm" aria-label="Location">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All locations</SelectItem>
            {shown.map((l) => (
              <SelectItem key={l.id} value={String(l.id)}>
                {l.active === false ? `${l.name} (archived)` : l.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      {archivedCount > 0 && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <Checkbox
            checked={showArchived}
            onCheckedChange={(checked) => setShowArchived(checked === true)}
            data-testid="checkbox-show-archived-locations"
          />
          Show archived
        </label>
      )}
    </div>
  );
}
