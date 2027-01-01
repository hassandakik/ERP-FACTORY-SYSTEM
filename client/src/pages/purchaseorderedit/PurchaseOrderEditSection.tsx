import { panelsText } from "@/i18n/catalog/panels";
import type { LineItem } from "./types";
// Extracted from ./PurchaseOrderEdit.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { OrderNumericInput } from "./components/OrderNumericInput";
import { OrderItemInput } from "./components/OrderItemInput";
import { useState } from "react";
import { searchAny } from "@shared/searchNormalization";
import { LineItemsHeader } from "./components/LineItemsHeader";
import { Pencil, Trash2 } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { focusScopedTestId } from "@/lib/scopedFocus";
import { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog, type purchaseordereditText } from "@/i18n/catalog/purchaseorderedit";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

type LineEditorModel = Pick<
  ReturnType<typeof usePurchaseOrderEditState>,
  | "activeRow"
  | "containerRef"
  | "filteredStockItems"
  | "itemDisplayName"
  | "focusIdRef"
  | "handleAddItem"
  | "handleItemChange"
  | "handleRemoveItem"
  | "handleSelectItem"
  | "highlightedIndex"
  | "items"
  | "itemsTotal"
  | "lineTotals"
  | "priceSymbol"
  | "searchTerm"
  | "setActiveRow"
  | "setHighlightedIndex"
  | "setSearchTerm"
  | "setShowItemSidebar"
  | "setSidebarTop"
  | "showItemSidebar"
  | "totalQuantity"
>;
/** Quantity, rate and what they come to, with the order's totals underneath. */
function amountColumns(
  { handleItemChange, itemsTotal, lineTotals, priceSymbol, totalQuantity }: LineEditorModel,
  t: typeof purchaseordereditText
): DataTableColumn<{ item: LineItem; index: number }>[] {
  return [
    {
      id: "quantity",
      header: t("purchaseorderedit.quantity"),
      align: "end",
      cell: ({ item, index }) => (
        <LineNumberInput
          {...{ item, index, handleItemChange }}
          field="quantity"
          label={t("purchaseorderedit.quantity")}
        />
      ),
      footer: formatNumber(totalQuantity, { maximumFractionDigits: 3 }),
      footerClassName: "font-mono font-bold",
    },
    {
      id: "rate",
      header: t("purchaseorderedit.rate"),
      align: "end",
      cell: ({ item, index }) => (
        <LineNumberInput {...{ item, index, handleItemChange }} field="rate" label={t("purchaseorderedit.rate")} />
      ),
    },
    {
      id: "lineTotal",
      header: t("purchaseorderedit.lineTotal"),
      numeric: true,
      className: "font-mono",
      cell: ({ index }) => (
        <>
          {priceSymbol}
          {formatNumber(lineTotals[index] || "0")}
        </>
      ),
      footer: (
        <>
          {priceSymbol}
          {formatNumber(itemsTotal)}
        </>
      ),
      footerClassName: "font-mono font-bold",
    },
  ];
}

export function PurchaseOrderEditSection({
  preserveLinkedIdentity = false,
  allowLinkedAddition = false,
  allowLinkedProductReplacement = false,
  model,
}: { model: LineEditorModel } & {
  preserveLinkedIdentity?: boolean;
  allowLinkedProductReplacement?: boolean;
  allowLinkedAddition?: boolean;
}) {
  const { activeRow, containerRef, handleAddItem, handleRemoveItem, items } = model;
  const [filter, setFilter] = useState("");
  const visible = items
    .map((item, index) => ({ item, index }))
    .filter(({ item, index }) => activeRow === index || searchAny(filter, model.itemDisplayName(item)));
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      <LineItemsHeader
        showAdd={!preserveLinkedIdentity || (allowLinkedAddition && !items.some((item) => item.id === undefined))}
        count={items.length}
        filter={filter}
        onFilter={setFilter}
        onAdd={() => {
          setFilter("");
          handleAddItem();
        }}
      />

      <div className="min-w-0 overflow-x-auto">
        <DataTable
          rows={visible}
          rowKey={({ item, index }) => item.id || `new-${index}`}
          density="compact"
          emptyMessage={
            items.length === 0 ? t("purchaseorderedit.noItemsClickAdd") : t("purchaseorderedit.noItemsFound")
          }
          footerWhenEmpty={items.length > 0}
          rowProps={({ index }) => ({
            className: activeRow === index ? "bg-primary/10" : "even:bg-muted/20",
            "data-testid": `row-item-${index}`,
          })}
          columns={[
            {
              id: "number",
              header: "#",
              align: "center",
              width: "2.5rem",
              phone: "hidden",
              className: "text-muted-foreground tabular-nums",
              cell: ({ index }) => index + 1,
            },
            {
              id: "item",
              header: t("purchaseorderedit.item"),
              width: "40%",
              phone: "title",
              cell: ({ item, index }) => (
                <OrderItemInput
                  model={model}
                  index={index}
                  item={item}
                  disabled={preserveLinkedIdentity && !allowLinkedProductReplacement}
                />
              ),
              footer: t("purchaseorderedit.total"),
              footerClassName: "text-end font-medium",
            },
            ...amountColumns(model, t),
            {
              id: "actions",
              header: "",
              label: panelsText("panels.actions"),
              width: "3rem",
              phone: "actions",
              cell: ({ item, index }) => (
                <LineButtons
                  index={index}
                  replaceDisabled={preserveLinkedIdentity && !allowLinkedProductReplacement}
                  removeDisabled={preserveLinkedIdentity && item.id !== undefined}
                  onReplace={() =>
                    focusScopedTestId(`input-item-name-${index}`, { select: true, anchor: containerRef.current })
                  }
                  onRemove={() => handleRemoveItem(index)}
                />
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}

function LineNumberInput(
  props: Pick<ReturnType<typeof usePurchaseOrderEditState>, "handleItemChange"> & {
    item: LineItem;
    index: number;
    field: "quantity" | "rate";
    label: string;
  }
) {
  return (
    <OrderNumericInput
      step={props.field === "quantity" ? "0.001" : "0.01"}
      value={props.item[props.field]}
      onChange={(event) => props.handleItemChange(props.index, props.field, event.target.value)}
      className="h-8 text-end tabular-nums"
      aria-label={props.label}
      data-testid={`input-${props.field}-${props.index}`}
    />
  );
}

function LineButtons({
  index,
  replaceDisabled,
  removeDisabled,
  onReplace,
  onRemove,
}: {
  index: number;
  replaceDisabled: boolean;
  removeDisabled: boolean;
  onReplace: () => void;
  onRemove: () => void;
}) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <div className="flex justify-end gap-1">
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-8"
        aria-label={t("purchaseorderedit.replaceItem")}
        disabled={replaceDisabled}
        onClick={onReplace}
      >
        <Pencil className="size-4" />
      </Button>
      <Button
        className="size-8"
        aria-label={t("purchaseorderedit.remove")}
        size="icon"
        variant="ghost"
        disabled={removeDisabled}
        onClick={onRemove}
        data-testid={`button-remove-item-${index}`}
      >
        <Trash2 className="h-4 w-4 text-destructive" />
      </Button>
    </div>
  );
}
