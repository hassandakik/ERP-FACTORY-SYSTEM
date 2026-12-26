import type { useFactorySheetsAndSacksState } from "./useFactorySheetsAndSacksState";
import { TableCell } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { MinusCircle, Pencil, PlusCircle, Trash2 } from "lucide-react";
import { factoryStockText } from "@/i18n/catalog/factory-stock";

export function renderStockActions({
  canEdit,
  setRestockItem,
  item,
  setDeductItem,
  setEditItem,
  setDeleteItem,
}: Pick<
  ReturnType<typeof useFactorySheetsAndSacksState>,
  "canEdit" | "setRestockItem" | "setDeductItem" | "setEditItem" | "setDeleteItem"
> & { item: ReturnType<typeof useFactorySheetsAndSacksState>["filtered"][number] }) {
  return (
    canEdit && (
      <TableCell className="text-end">
        <div className="flex items-center justify-end gap-0.5">
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setRestockItem(item)}
            title={factoryStockText("factory-stock.addStock2")}
            aria-label={factoryStockText("factory-stock.addStock3", { name: String(item.name) })}
            className="h-8 w-8 rounded-lg hover:bg-success-soft"
          >
            <PlusCircle className="h-4 w-4 text-success-soft-foreground" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setDeductItem(item)}
            title={factoryStockText("factory-stock.deduct")}
            aria-label={factoryStockText("factory-stock.deduct2", { name: String(item.name) })}
            className="h-8 w-8 rounded-lg hover:bg-warning-soft"
          >
            <MinusCircle className="h-4 w-4 text-warning-soft-foreground" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setEditItem(item)}
            title={factoryStockText("factory-stock.edit2")}
            aria-label={factoryStockText("factory-stock.edit3", { name: String(item.name) })}
            className="h-8 w-8 rounded-lg hover:bg-primary/10"
          >
            <Pencil className="h-4 w-4 text-primary" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setDeleteItem(item)}
            title={factoryStockText("factory-stock.delete")}
            aria-label={factoryStockText("factory-stock.delete2", { name: String(item.name) })}
            className="h-8 w-8 rounded-lg hover:bg-destructive-soft"
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      </TableCell>
    )
  );
}
