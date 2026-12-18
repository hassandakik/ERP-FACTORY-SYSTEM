import type { useFactorySheetsAndSacksState } from "./useFactorySheetsAndSacksState";
import { TableCell } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { MinusCircle, Pencil, PlusCircle, Trash2 } from "lucide-react";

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
            title="Add Stock"
            aria-label={`Add Stock ${item.name}`}
            className="h-8 w-8 rounded-lg hover:bg-success-soft"
          >
            <PlusCircle className="h-4 w-4 text-success-soft-foreground" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setDeductItem(item)}
            title="Deduct"
            aria-label={`Deduct ${item.name}`}
            className="h-8 w-8 rounded-lg hover:bg-warning-soft"
          >
            <MinusCircle className="h-4 w-4 text-warning-soft-foreground" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setEditItem(item)}
            title="Edit"
            aria-label={`Edit ${item.name}`}
            className="h-8 w-8 rounded-lg hover:bg-blue-500/10"
          >
            <Pencil className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setDeleteItem(item)}
            title="Delete"
            aria-label={`Delete ${item.name}`}
            className="h-8 w-8 rounded-lg hover:bg-destructive-soft"
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      </TableCell>
    )
  );
}
