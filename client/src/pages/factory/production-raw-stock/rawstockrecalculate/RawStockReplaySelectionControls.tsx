// Extracted from ./RawStockReplayTab.tsx
import { Button } from "@/components/ui/button";
import type { RawStockReplayPanelModel } from "./RawStockReplayPanelModel";

export function RawStockReplaySelectionControls({ m, safeIds }: { m: RawStockReplayPanelModel; safeIds: number[] }) {
  const select = (ids: number[]) => {
    m.setSelectedSupplierIds(new Set(ids));
    // The prepared token covers one exact selection.
    m.setPreparedReplayToken(null);
  };
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 border-b text-xs text-muted-foreground bg-muted/20">
      <Button size="sm" variant="ghost" className="h-6 text-xs px-2" onClick={() => select(safeIds)}>
        Select All
      </Button>
      <Button size="sm" variant="ghost" className="h-6 text-xs px-2" onClick={() => select([])}>
        Clear
      </Button>
      <span className="ms-auto font-medium">
        {m.selectedSupplierIds.size}/{safeIds.length} selected
      </span>
    </div>
  );
}
