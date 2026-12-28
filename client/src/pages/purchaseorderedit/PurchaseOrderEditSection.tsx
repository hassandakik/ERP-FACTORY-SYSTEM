import { ActionsHead } from "@/components/ui/actions-head";
import type { StockItem, LineItem } from "./types";
// Extracted from ./PurchaseOrderEdit.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { LineItemsHeader } from "./components/LineItemsHeader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Trash2 } from "lucide-react";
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
      <TableCell className="text-end font-medium">{t("purchaseorderedit.total")}</TableCell>
      <TableCell className="text-end font-mono font-bold">{formatNumber(totalQuantity)}</TableCell>
      <TableCell></TableCell>
      <TableCell className="text-end font-mono font-bold">
        {priceSymbol}
        {formatNumber(parseFloat(itemsTotal))}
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
        <TableHead className="w-[40%]">{t("purchaseorderedit.item")}</TableHead>
        <TableHead className="text-end">{t("purchaseorderedit.quantity")}</TableHead>
        <TableHead className="text-end">{t("purchaseorderedit.rate")}</TableHead>
        <TableHead className="text-end">{t("purchaseorderedit.lineTotal")}</TableHead>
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
    filteredStockItems,
    itemDisplayName,
    focusIdRef,
    handleAddItem,
    handleItemChange,
    handleRemoveItem,
    handleSelectItem,
    highlightedIndex,
    items,
    itemsTotal,
    lineTotals,
    priceSymbol,
    searchTerm,
    setActiveRow,
    setHighlightedIndex,
    setSearchTerm,
    setShowItemSidebar,
    setSidebarTop,
    showItemSidebar,
    totalQuantity,
  } = model;
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <div className="space-y-2">
      <LineItemsHeader
        showAdd={!preserveLinkedIdentity || (allowLinkedAddition && !items.some((item) => item.id === undefined))}
        onAdd={handleAddItem}
      />

      <div className="border rounded-md overflow-x-auto">
        <Table mobileLayout="cards">
          <LineItemHeadings />
          <TableBody>
            {items.map((item, index) => (
              <TableRow key={item.id || `new-${index}`} data-testid={`row-item-${index}`}>
                <TableCell>
                  <input
                    type="text"
                    disabled={preserveLinkedIdentity && !allowLinkedProductReplacement}
                    value={activeRow === index ? searchTerm : itemDisplayName(item)}
                    onChange={(event) => {
                      setSearchTerm(event.target.value);
                      setHighlightedIndex(0);
                    }}
                    onFocus={(event) => {
                      focusIdRef.current += 1;
                      setActiveRow(index);
                      setSearchTerm(itemDisplayName(item));
                      setHighlightedIndex(0);
                      setShowItemSidebar(true);
                      const row = event.currentTarget.closest("tr");
                      const container = containerRef.current;
                      if (row && container) {
                        const rowRect = row.getBoundingClientRect();
                        const containerRect = container.getBoundingClientRect();
                        setSidebarTop(rowRect.top - containerRect.top);
                      }
                    }}
                    onBlur={() => {
                      const focusIdAtBlur = focusIdRef.current;
                      setTimeout(() => {
                        if (focusIdRef.current === focusIdAtBlur) {
                          setActiveRow(null);
                          setSearchTerm("");
                          setShowItemSidebar(false);
                        }
                      }, 200);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                        if (!showItemSidebar || !filteredStockItems.length) return;
                        event.preventDefault();

                        moveItemHighlight(setHighlightedIndex, event, filteredStockItems, highlightedIndex);
                      } else if (event.key === "Enter") {
                        event.preventDefault();
                        event.stopPropagation();
                        if (showItemSidebar && filteredStockItems.length > 0) {
                          handleSelectItem(filteredStockItems[highlightedIndex]);
                        }
                      } else if (event.key === "Tab" && !event.shiftKey) {
                        navigatePurchaseItems({ index, items, event, setShowItemSidebar, setSearchTerm });
                      }
                    }}
                    placeholder={t("purchaseorderedit.typeToSearch")}
                    aria-label={t("purchaseorderedit.item")}
                    className="w-full h-9 px-3 rounded-md border bg-background outline-hidden focus:ring-2 focus:ring-ring"
                    data-testid={`input-item-name-${index}`}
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
                  {formatNumber(parseFloat(lineTotals[index] || "0"))}
                </TableCell>
                <TableCell>
                  <Button
                    aria-label={t("purchaseorderedit.remove")}
                    size="icon"
                    variant="ghost"
                    disabled={preserveLinkedIdentity && item.id !== undefined}
                    onClick={() => handleRemoveItem(index)}
                    data-testid={`button-remove-item-${index}`}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {items.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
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

function moveItemHighlight(
  setHighlightedIndex: React.Dispatch<React.SetStateAction<number>>,
  event: React.KeyboardEvent<HTMLInputElement>,
  filteredStockItems: StockItem[],
  highlightedIndex: number
) {
  setHighlightedIndex(
    event.key === "ArrowDown"
      ? Math.min(filteredStockItems.length - 1, highlightedIndex + 1)
      : Math.max(0, highlightedIndex - 1)
  );
}

function navigatePurchaseItems({
  index,
  items,
  event,
  setShowItemSidebar,
  setSearchTerm,
}: {
  index: number;
  items: LineItem[];
  event: React.KeyboardEvent<HTMLInputElement>;
  setShowItemSidebar: React.Dispatch<React.SetStateAction<boolean>>;
  setSearchTerm: React.Dispatch<React.SetStateAction<string>>;
}) {
  if (index + 1 < items.length) {
    event.preventDefault();
    focusScopedTestId(`input-item-name-${index + 1}`, {
      anchor: event.currentTarget,
    });
  } else {
    setShowItemSidebar(false);
    setSearchTerm("");
  }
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
      <NumericInput
        step="0.01"
        value={props.item[props.field]}
        onChange={(event) => props.handleItemChange(props.index, props.field, event.target.value)}
        className="text-end"
        aria-label={props.label}
        data-testid={`input-${props.field}-${props.index}`}
      />
    </TableCell>
  );
}
