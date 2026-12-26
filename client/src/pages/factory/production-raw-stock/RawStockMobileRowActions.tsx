// Extracted from ./RawStockTable.tsx
import { Button } from "@/components/ui/button";
import { Plus, MinusCircle, Layers } from "lucide-react";
import { type RawStockRow } from "./RawStockTableHeader";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function RawStockMobileRowActions({
  onAdjust,
  row,
  onDeduct,
  onAddToBatch,
}: {
  onAdjust: (row: RawStockRow) => void;
  row: RawStockRow;
  onDeduct: (row: RawStockRow) => void;
  onAddToBatch: (row: RawStockRow) => void;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="grid grid-cols-3 gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-w-0 gap-1 px-2 text-xs text-primary"
        onClick={() => onAdjust(row)}
        data-testid={`button-adjust-mobile-${row.supplierId}`}
      >
        <Plus className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{t("factory-raw.adjust")}</span>
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-w-0 gap-1 px-2 text-xs text-destructive"
        onClick={() => onDeduct(row)}
        data-testid={`button-deduct-mobile-${row.supplierId}`}
      >
        <MinusCircle className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{t("factory-raw.deduct")}</span>
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-w-0 gap-1 px-2 text-xs text-success-soft-foreground"
        onClick={() => onAddToBatch(row)}
        data-testid={`button-batch-mobile-${row.supplierId}`}
      >
        <Layers className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{t("factory-raw.batch")}</span>
      </Button>
    </div>
  );
}
