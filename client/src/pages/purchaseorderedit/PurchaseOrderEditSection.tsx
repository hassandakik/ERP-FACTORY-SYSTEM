import { ActionsHead } from "@/components/ui/actions-head";
import type { LineItem } from "./types";
// Extracted from ./PurchaseOrderEdit.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { OrderNumericInput } from "./components/OrderNumericInput";
import { OrderItemInput } from "./components/OrderItemInput";
import { useState } from "react";
import { searchAny } from "@shared/searchNormalization";
import { LineItemsHeader } from "./components/LineItemsHeader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pencil, Trash2 } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { focusScopedTestId } from "@/lib/scopedFocus";
import { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";

/** Total quantity and value of the lines. */
function LineItemTotals({
  totalQuantity,
  priceSymbol,
  itemsTotal,
}: {
  totalQuantity: number;
  priceSymbol: string;
  itemsTotal: string;
}) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <TableRow className="bg-muted/50">
      <TableCell />
      <TableCell className="text-end font-medium">{t("purchaseorderedit.total")}</TableCell>
      <TableCell className="text-end font-mono font-bold">
        {formatNumber(totalQuantity, { maximumFractionDigits: 3 })}
      </TableCell>
      <TableCell></TableCell>
      <TableCell className="text-end font-mono font-bold">
        {priceSymbol}
        {formatNumber(itemsTotal)}
      </TableCell>
      <TableCell></TableCell>
    </TableRow>
  );
}

/** Column headings of the order lines. */
function LineItemHeadings() {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead className="w-10 text-center">#</TableHead>
        <TableHead className="w-[40%]">{t("purchaseorderedit.item")}</TableHead>
        <TableHead className="h-8 text-end tabular-nums">{t("purchaseorderedit.quantity")}</TableHead>
        <TableHead className="h-8 text-end tabular-nums">{t("purchaseorderedit.rate")}</TableHead>
        <TableHead className="h-8 text-end tabular-nums">{t("purchaseorderedit.lineTotal")}</TableHead>
        <ActionsHead className="w-12" />
      </TableRow>
    </TableHeader>
  );
}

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
  const {
    activeRow,
    containerRef,
    handleAddItem,
    handleItemChange,
    handleRemoveItem,
    items,
    itemsTotal,
    lineTotals,
    priceSymbol,
    totalQuantity,
  } = model;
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
        <Table mobileLayout="cards" density="compact">
          <LineItemHeadings />
          <TableBody>
            {visible.map(({ item, index }) => (
              <TableRow
                className={activeRow === index ? "bg-primary/10" : "even:bg-muted/20"}
                key={item.id || `new-${index}`}
                data-testid={`row-item-${index}`}
              >
                <TableCell className="text-center text-muted-foreground tabular-nums">{index + 1}</TableCell>
                <TableCell>
                  <OrderItemInput
                    model={model}
                    index={index}
                    item={item}
                    disabled={preserveLinkedIdentity && !allowLinkedProductReplacement}
                  />
                </TableCell>
                <LineNumberCell
                  {...{ item, index, handleItemChange }}
                  field="quantity"
                  label={t("purchaseorderedit.quantity")}
                />
                <LineNumberCell
                  {...{ item, index, handleItemChange }}
                  field="rate"
                  label={t("purchaseorderedit.rate")}
                />
                <TableCell className="text-end font-mono">
                  {priceSymbol}
                  {formatNumber(lineTotals[index] || "0")}
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      aria-label={t("purchaseorderedit.replaceItem")}
                      disabled={preserveLinkedIdentity && !allowLinkedProductReplacement}
                      onClick={() =>
                        focusScopedTestId(`input-item-name-${index}`, { select: true, anchor: containerRef.current })
                      }
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      className="size-8"
                      aria-label={t("purchaseorderedit.remove")}
                      size="icon"
                      variant="ghost"
                      disabled={preserveLinkedIdentity && item.id !== undefined}
                      onClick={() => handleRemoveItem(index)}
                      data-testid={`button-remove-item-${index}`}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {items.length > 0 && visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                  {t("purchaseorderedit.noItemsFound")}
                </TableCell>
              </TableRow>
            )}
            {items.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                  {t("purchaseorderedit.noItemsClickAdd")}
                </TableCell>
              </TableRow>
            )}
            {items.length > 0 && (
              <LineItemTotals totalQuantity={totalQuantity} priceSymbol={priceSymbol} itemsTotal={itemsTotal} />
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function LineNumberCell(
  props: Pick<ReturnType<typeof usePurchaseOrderEditState>, "handleItemChange"> & {
    item: LineItem;
    index: number;
    field: "quantity" | "rate";
    label: string;
  }
) {
  return (
    <TableCell>
      <OrderNumericInput
        step={props.field === "quantity" ? "0.001" : "0.01"}
        value={props.item[props.field]}
        onChange={(event) => props.handleItemChange(props.index, props.field, event.target.value)}
        className="h-8 text-end tabular-nums"
        aria-label={props.label}
        data-testid={`input-${props.field}-${props.index}`}
      />
    </TableCell>
  );
}
