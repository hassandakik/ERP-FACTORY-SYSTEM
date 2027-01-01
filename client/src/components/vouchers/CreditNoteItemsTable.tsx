// Extracted from ./CreditNoteTabCardSection.tsx: the returned items in the credit note cart.
import { Trash2 } from "lucide-react";
import { formatNumber, formatQuantity } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { NumericInput } from "@/components/ui/numeric-input";
import type { CreditNoteItem } from "./CreditNoteTabTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

const quantityOf = (item: CreditNoteItem) => parseFloat(item.quantity);

export function CreditNoteItemsTable({
  items,
  noteCurrency,
  onInventoryCostChange,
  onRemove,
}: {
  items: CreditNoteItem[];
  noteCurrency: string;
  onInventoryCostChange: (index: number, cost: string) => void;
  onRemove: (index: number) => void;
}) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  return (
    <DataTable
      rows={items}
      rowKey={(item) => item.rowKey}
      rowProps={(_item, index) => ({ "data-testid": `credit-note-item-${index}` })}
      columns={[
        { id: "item", header: t("vouchers.item"), className: "font-medium", cell: (item) => item.stockItemName },
        { id: "location", header: t("vouchers.location"), cell: (item) => item.locationName },
        {
          id: "quantity",
          header: t("vouchers.qty"),
          numeric: true,
          className: "font-mono",
          cell: (item) => (
            <>
              {formatQuantity(quantityOf(item), 0)} {item.uom}
            </>
          ),
        },
        {
          id: "refundRate",
          header: tNode("vouchers.refundRate2", { noteCurrency }),
          numeric: true,
          className: "font-mono",
          cell: (item) => formatNumber(parseFloat(item.refundRate)),
        },
        {
          id: "refundAmount",
          header: t("vouchers.refundAmt"),
          numeric: true,
          className: "font-mono text-primary",
          cell: (item) => formatNumber(quantityOf(item) * parseFloat(item.refundRate)),
        },
        {
          id: "inventoryCost",
          header: t("vouchers.invCostUsd"),
          align: "end",
          cell: (item, index) => (
            <InventoryCostInput index={index} item={item} onInventoryCostChange={onInventoryCostChange} />
          ),
        },
        {
          id: "inventoryValue",
          header: t("vouchers.invValueUsd"),
          numeric: true,
          className: "font-mono text-muted-foreground",
          cell: (item) => formatNumber(quantityOf(item) * parseFloat(item.inventoryCost)),
        },
        {
          id: "remove",
          header: "",
          label: t("vouchers.remove2"),
          phone: "actions",
          cell: (item, index) => <RemoveItemButton index={index} item={item} onRemove={onRemove} />,
        },
      ]}
    />
  );
}

/** What the returned goods are worth in stock, per unit. */
function InventoryCostInput({
  index,
  item,
  onInventoryCostChange,
}: {
  index: number;
  item: CreditNoteItem;
  onInventoryCostChange: (index: number, cost: string) => void;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <NumericInput
      step="0.01"
      value={item.inventoryCost}
      onChange={(event) => onInventoryCostChange(index, event.target.value)}
      className="w-20 h-8 text-end font-mono text-sm"
      aria-label={t("vouchers.inventoryCost", { stockItemName: String(item.stockItemName) })}
      data-testid={`input-inv-cost-${index}`}
    />
  );
}

/** Takes an item off the credit note. */
function RemoveItemButton({
  index,
  item,
  onRemove,
}: {
  index: number;
  item: CreditNoteItem;
  onRemove: (index: number) => void;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={() => onRemove(index)}
      aria-label={t("vouchers.remove", { stockItemName: String(item.stockItemName) })}
      data-testid={`button-remove-item-${index}`}
    >
      <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
    </Button>
  );
}
