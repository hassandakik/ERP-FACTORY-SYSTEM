// Extracted from ./RawStockReplayTab.tsx
import { Button } from "@/components/ui/button";
import type { RawStockReplayPanelModel } from "./RawStockReplayPanelModel";

export function RawStockReplaySelectionControls({
  m,
  safeIds,
  forceableIds,
  selectedSupplierIds,
  totalSelectable,
}: {
  m: { m: RawStockReplayPanelModel }["m"];
  safeIds: number[];
  forceableIds: number[];
  selectedSupplierIds: Set<number>;
  totalSelectable: number;
}) {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 border-b text-xs text-muted-foreground bg-muted/20">
      <Button
        size="sm"
        variant="ghost"
        className="h-6 text-xs px-2"
        onClick={() => {
          m.setSelectedSupplierIds(new Set([...safeIds, ...forceableIds]));
          m.setPreparedReplayToken(null);
        }}
      >
        Select All
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="h-6 text-xs px-2"
        onClick={() => {
          m.setSelectedSupplierIds(new Set(safeIds));
          m.setPreparedReplayToken(null);
        }}
      >
        Safe Only
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="h-6 text-xs px-2"
        onClick={() => {
          m.setSelectedSupplierIds(new Set());
          m.setPreparedReplayToken(null);
        }}
      >
        Clear
      </Button>
      <span className="ms-auto font-medium">
        {selectedSupplierIds.size}/{totalSelectable} selected
        {forceableIds.some((id) => selectedSupplierIds.has(id)) && (
          <span className="ms-1 text-warning-soft-foreground">(includes quantity-mismatch override)</span>
        )}
      </span>
    </div>
  );
}
