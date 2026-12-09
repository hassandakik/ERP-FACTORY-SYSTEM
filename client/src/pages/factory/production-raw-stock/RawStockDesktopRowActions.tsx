// Extracted from ./RawStockTable.tsx
import { TableCell } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Plus, MinusCircle, Layers } from "lucide-react";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { type RawStockRow } from "./RawStockTableHeader";

export function RawStockDesktopRowActions({
  recordChanges,
  onAdjust,
  row,
  onDeduct,
  onAddToBatch,
}: {
  recordChanges: ExistingRecordChangeAccess;
  onAdjust: (row: RawStockRow) => void;
  row: RawStockRow;
  onDeduct: (row: RawStockRow) => void;
  onAddToBatch: (row: RawStockRow) => void;
}) {
  return (
    <TableCell className="py-3 text-right pr-4">
      {recordChanges.allowed && (
        <div className="flex items-center justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100">
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-primary hover:bg-primary/10"
            onClick={() => onAdjust(row)}
            title="Adjust stock cost/qty"
            data-testid={`button-adjust-${row.supplierId}`}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-destructive hover:bg-destructive/10"
            onClick={() => onDeduct(row)}
            title="Deduct damaged/wasted stock"
            data-testid={`button-deduct-${row.supplierId}`}
          >
            <MinusCircle className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-success-soft-foreground hover:bg-success-soft"
            onClick={() => onAddToBatch(row)}
            title="Add to mix batch"
            data-testid={`button-batch-${row.supplierId}`}
          >
            <Layers className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </TableCell>
  );
}
