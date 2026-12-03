// Extracted from ./CreditNoteTabCardSection.tsx: one returned item in the credit note cart.
import { Trash2 } from "lucide-react";
import { formatNumber } from "@/lib/formatNumber";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableCell, TableRow } from "@/components/ui/table";
import type { CreditNoteItem } from "./CreditNoteTabTypes";

export function CreditNoteItemRow({
  item,
  index,
  onInventoryCostChange,
  onRemove,
}: {
  item: CreditNoteItem;
  index: number;
  onInventoryCostChange: (index: number, cost: string) => void;
  onRemove: (index: number) => void;
}) {
  const qty = parseFloat(item.quantity);
  const refundAmt = qty * parseFloat(item.refundRate);
  const invValue = qty * parseFloat(item.inventoryCost);
  return (
    <TableRow data-testid={`credit-note-item-${index}`}>
      <TableCell className="font-medium">{item.stockItemName}</TableCell>
      <TableCell>{item.locationName}</TableCell>
      <TableCell className="text-right font-mono">
        {formatNumber(qty, 0)} {item.uom}
      </TableCell>
      <TableCell className="text-right font-mono">{formatNumber(parseFloat(item.refundRate))}</TableCell>
      <TableCell className="text-right font-mono text-primary">{formatNumber(refundAmt)}</TableCell>
      <TableCell className="text-right">
        <Input
          type="number"
          step="0.01"
          value={item.inventoryCost}
          onChange={(event) => onInventoryCostChange(index, event.target.value)}
          className="w-20 h-8 text-right font-mono text-sm"
          aria-label={`Inventory cost for ${item.stockItemName}`}
          data-testid={`input-inv-cost-${index}`}
        />
      </TableCell>
      <TableCell className="text-right font-mono text-muted-foreground">{formatNumber(invValue)}</TableCell>
      <TableCell>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => onRemove(index)}
          aria-label={`Remove ${item.stockItemName}`}
          data-testid={`button-remove-item-${index}`}
        >
          <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
        </Button>
      </TableCell>
    </TableRow>
  );
}
