// Extracted from ./RawStockTable.tsx
import { TableCell } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Plus, MinusCircle, Layers } from "lucide-react";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { type RawStockRow } from "./RawStockTableHeader";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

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
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <TableCell className="py-3 text-end pe-4">
      {recordChanges.allowed && (
        <div className="flex items-center justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100">
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-primary hover:bg-primary/10"
            onClick={() => onAdjust(row)}
            title={t("factory-raw.adjustStockCostQty")}
            data-testid={`button-adjust-${row.supplierId}`}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-destructive hover:bg-destructive/10"
            onClick={() => onDeduct(row)}
            title={t("factory-raw.deductDamagedWastedStock")}
            data-testid={`button-deduct-${row.supplierId}`}
          >
            <MinusCircle className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-success-soft-foreground hover:bg-success-soft"
            onClick={() => onAddToBatch(row)}
            title={t("factory-raw.addToMixBatch")}
            data-testid={`button-batch-${row.supplierId}`}
          >
            <Layers className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </TableCell>
  );
}
