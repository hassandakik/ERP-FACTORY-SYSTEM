// Extracted from ./CreateTransferDialog.tsx: the lines of a new transfer, with their quantities.
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import type { NewTransferItem } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function NewTransferItemsTable({
  items,
  onQuantity,
  onRemove,
}: {
  items: NewTransferItem[];
  onQuantity: (index: number, quantity: string) => void;
  onRemove: (index: number) => void;
}) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <div className="border rounded-md overflow-hidden">
      <div className="grid grid-cols-[minmax(0,1fr)_96px_44px] sm:grid-cols-[1fr_120px_36px] bg-muted/30 border-b px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide gap-2">
        <span>{t("pos.newTransferItemsTable.item")}</span>
        <span>{t("pos.newTransferItemsTable.quantity")}</span>
        <span />
      </div>
      {items.map((item, idx) => (
        <div
          key={item.stockItemId}
          className="grid grid-cols-[minmax(0,1fr)_96px_44px] sm:grid-cols-[1fr_120px_36px] items-center px-3 py-2 gap-2 border-b last:border-b-0"
        >
          <span className="text-sm font-medium truncate">{item.stockItemName}</span>
          <NumericInput
            min="0"
            step="any"
            value={item.quantity}
            onChange={(e) => onQuantity(idx, e.target.value)}
            className="h-8 text-sm text-end font-mono"
            placeholder="0"
            aria-label={t("pos.newTransferItemsTable.quantityFor", { stockItemName: String(item.stockItemName) })}
            data-testid={`input-qty-${item.stockItemId}`}
          />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={() => onRemove(idx)}
            aria-label={t("pos.newTransferItemsTable.remove", { stockItemName: String(item.stockItemName) })}
            data-testid={`button-remove-item-${idx}`}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      ))}
    </div>
  );
}
