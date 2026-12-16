import { DraftHeader } from "./mhd/MhdDraftEditor";
import { SoldHeader } from "./mhd/MhdSales";
import type { ReactNode } from "react";
import { locationItemFields, type LocationItemField } from "./locationItemHeaders";

export type RenderItemColumnHeader = (field: LocationItemField, surface: "desktop" | "mobile") => ReactNode;

export function LocationInventoryItemMobileHeaders({ render }: { render: RenderItemColumnHeader }) {
  return (
    <div className="flex flex-wrap gap-1 border-b p-2" aria-label="Location item column filters">
      {locationItemFields.map((field) => (
        <span key={field}>{render(field, "mobile")}</span>
      ))}
    </div>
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
  return (
    <thead className="sticky top-0 z-10 bg-violet-50/90 dark:bg-violet-950/40">
      <tr className="h-11 border-b border-violet-200/60 text-muted-foreground dark:border-violet-400/20">
        <th className="text-start px-3 font-medium">{renderColumnHeader?.("item", "desktop") ?? "Item"}</th>
        {showMovement ? (
          <>
            <th className="text-start px-3 font-medium">Category</th>
            <th className="text-end px-3 font-medium">Opening (BL)</th>
            <th className="text-end px-3 font-medium">Closing (BL)</th>
            <th className="text-end px-3 font-medium">Movement</th>
          </>
        ) : (
          <>
            <th className="text-start px-3 font-medium">{renderColumnHeader?.("category", "desktop") ?? "Category"}</th>
            <th className={`text-end px-3 font-medium ${canViewCost ? "" : "pe-6"}`}>
              {renderColumnHeader?.("quantity", "desktop") ?? "Quantity"}
            </th>
          </>
        )}
        {canViewCost && (
          <>
            <th className="text-end px-3 font-medium">Avg Rate</th>
            <th className="text-end px-3 pe-6 font-medium">Total Value</th>
          </>
        )}
        <SoldHeader />
        <DraftHeader />
      </tr>
    </thead>
  );
}
