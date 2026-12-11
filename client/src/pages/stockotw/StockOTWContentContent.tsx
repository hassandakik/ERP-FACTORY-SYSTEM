import { StockReportColumnControls, useStockReportColumnMenus, type StockReportColumn } from "../stock-ledger/stockReportColumnMenus";
import { OtwContainerDetails } from "./OtwContainerDetails";
// Extracted from ./StockOTWContent.tsx
import { Fragment } from "react";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useStockOTWContentState } from "./useStockOTWContentState";
import type { GroupedStockItem } from "@/lib/stockOtwWirePayload";
import { activationProps } from "@/lib/keyboardActivation";

export function StockOTWContentContent({
  columnFiltersReady,
  columnCostFieldsAllowed,
  columnFilterScope,
  displayTotal,
  expandedItems,
  filteredItems,
  formatAmount,
  toggleItemExpanded,
  totalQuantity,
  uniqueItemCount,
}: Pick<
  ReturnType<typeof useStockOTWContentState>,
  | "columnFiltersReady"
  | "columnCostFieldsAllowed"
  | "columnFilterScope"
  | "displayTotal"
  | "expandedItems"
  | "filteredItems"
  | "formatAmount"
  | "toggleItemExpanded"
  | "totalQuantity"
  | "uniqueItemCount"
>) {
  const columns: StockReportColumn<GroupedStockItem>[] = [
    { id: "item", label: "Item Name", kind: "text", value: (r) => r.stockItemName },
    { id: "grade", label: "Grade", kind: "text", value: (r) => r.gradeName },
    { id: "category", label: "Category", kind: "text", value: (r) => r.categoryName },
    { id: "containers", label: "Containers", kind: "number", value: (r) => r.containerCount },
    { id: "qty", label: "Quantity", kind: "number", value: (r) => r.totalQuantity },
    ...(columnCostFieldsAllowed ? [{ id: "cost", label: "Total Cost", kind: "number" as const, value: (r: GroupedStockItem) => r.totalCost }] : []),
    { id: "supplier", label: "Supplier(s)", kind: "text", value: (r) => [...new Set(r.containers.map((c) => c.supplierName).filter(Boolean))].sort().join(", ") || null },
  ];
  const menus = useStockReportColumnMenus(columnFiltersReady ? filteredItems : [], columns,
    JSON.stringify([columnFilterScope, columnFiltersReady]), "stock-otw-items");
  const visible = columnFiltersReady ? menus.filteredRows : filteredItems;
  const originalIndexes = new Map(filteredItems.map((r, index) => [r, index]));
  return (
    <>
      {columnFiltersReady ? <StockReportColumnControls menus={menus} allSurfaces /> : <p className="text-xs text-muted-foreground">Column filters require all stock-on-the-way sources to be loaded.</p>}
      {!visible.length && <p className="p-4 text-center text-muted-foreground">No items match the column filters.</p>}
      {/* Desktop table — borderless card, full-width */}
      <div className="hidden md:block phone-land:hidden">
        <Table mobileLayout="cards">
          <TableHeader className="bg-muted">
            <TableRow>
              <TableHead className="w-10 ps-4">
                <span className="sr-only">Details</span>
              </TableHead>
              <TableHead>Item Name</TableHead>
              <TableHead className="text-end">Quantity</TableHead>
              <TableHead className="text-end">Total Cost</TableHead>
              <TableHead>Supplier</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((item) => {
              const index = originalIndexes.get(item)!;
              const isExpanded = expandedItems.has(item.stockItemName);
              return (
                <Fragment key={item.stockItemName}>
                  <TableRow
                    data-testid={`row-item-${index}`}
                    className="hover-elevate cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    tabIndex={0}
                    aria-label={`${isExpanded ? "Collapse" : "Expand"} containers for ${item.stockItemName}`}
                    onClick={() => toggleItemExpanded(item.stockItemName)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        toggleItemExpanded(item.stockItemName);
                      }
                    }}
                  >
                    <TableCell className="ps-4">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-expanded={isExpanded}
                        aria-label={`${isExpanded ? "Collapse" : "Expand"} containers for ${item.stockItemName}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleItemExpanded(item.stockItemName);
                        }}
                        data-testid={`button-expand-${index}`}
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                        )}
                      </Button>
                    </TableCell>
                    <TableCell className="font-medium">
                      <div>{item.stockItemName}</div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {item.gradeName && (
                          <Badge variant="outline" className="text-xs" data-testid={`grade-${index}`}>
                            {item.gradeName}
                          </Badge>
                        )}
                        {item.categoryName && (
                          <Badge variant="secondary" className="text-xs" data-testid={`category-${index}`}>
                            {item.categoryName}
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {item.containerCount} container{item.containerCount !== 1 ? "s" : ""}
                      </div>
                    </TableCell>
                    <TableCell className="text-end font-mono font-semibold">
                      {Math.round(item.totalQuantity).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-end font-mono">{formatAmount(item.totalCost)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{supplierLabel(item)}</TableCell>
                  </TableRow>
                  {isExpanded && (
                    <TableRow className="bg-muted/30">
                      <TableCell colSpan={5}>
                        <OtwContainerDetails item={item} itemIndex={index} formatAmount={formatAmount} ready={columnFiltersReady}
                          costFieldsAllowed={columnCostFieldsAllowed} scope={columnFilterScope} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
          </TableBody>
          <TableFooter className="bg-muted/40">
            <TableRow className="font-semibold">
              <TableCell className="ps-4"></TableCell>
              <TableCell>Total ({uniqueItemCount} items)</TableCell>
              <TableCell className="text-end font-mono" data-testid="text-summary-quantity">
                {Math.round(totalQuantity).toLocaleString()}
              </TableCell>
              <TableCell className="text-end font-mono" data-testid="text-summary-value">
                {formatAmount(displayTotal)}
              </TableCell>
              <TableCell></TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden phone-land:block space-y-2">
        {visible.map((item) => {
              const index = originalIndexes.get(item)!;
          const isExpanded = expandedItems.has(item.stockItemName);
          return (
            <div key={item.stockItemName} data-testid={`row-item-${index}`}>
              <div
                className="bg-card border rounded-xl p-4 cursor-pointer hover-elevate"
                {...activationProps(() => toggleItemExpanded(item.stockItemName))}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
                    )}
                    <div className="min-w-0">
                      <div className="font-medium text-sm">{item.stockItemName}</div>
                      {(item.gradeName || item.categoryName) && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {item.gradeName && (
                            <Badge variant="outline" className="text-xs" data-testid={`grade-mobile-${index}`}>
                              {item.gradeName}
                            </Badge>
                          )}
                          {item.categoryName && (
                            <Badge variant="secondary" className="text-xs" data-testid={`category-mobile-${index}`}>
                              {item.categoryName}
                            </Badge>
                          )}
                        </div>
                      )}
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {item.containerCount} container{item.containerCount !== 1 ? "s" : ""} · {supplierLabel(item)}
                      </div>
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <p className="text-sm font-mono font-semibold">{formatAmount(item.totalCost)}</p>
                    <p className="text-xs text-muted-foreground font-mono">
                      {Math.round(item.totalQuantity).toLocaleString()} units
                    </p>
                  </div>
                </div>
              </div>
              {isExpanded && (
                <div className="ms-4 mt-1">
                  <OtwContainerDetails item={item} itemIndex={index} formatAmount={formatAmount} ready={columnFiltersReady}
                    costFieldsAllowed={columnCostFieldsAllowed} scope={columnFilterScope} />
                </div>
              )}
            </div>
          );
        })}
        {/* Mobile total row */}
        <div className="bg-muted/40 rounded-xl px-4 py-3 flex justify-between items-center">
          <span className="text-sm font-semibold">Total ({uniqueItemCount} items)</span>
          <div className="text-end">
            <p className="text-sm font-mono font-semibold">{formatAmount(displayTotal)}</p>
            <p className="text-xs text-muted-foreground font-mono">
              {Math.round(totalQuantity).toLocaleString()} units
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

function supplierLabel(item: GroupedStockItem): string {
  const names = Array.from(new Set(item.containers.map((c) => c.supplierName)));
  return names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`;
}
