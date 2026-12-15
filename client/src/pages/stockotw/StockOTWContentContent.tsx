import { supplierLabel } from "./stockOtwColumnHeaders";
import { OtwContainerDetails } from "./OtwContainerDetails";
// Extracted from ./StockOTWContent.tsx
import { Fragment, useState } from "react";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useStockOTWContentState } from "./useStockOTWContentState";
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
  // The desktop table and phone cards are mounted together. Own their expanded
  // container rules once here, scoped to the authorized dataset and cost grants.
  const ruleScope = JSON.stringify([columnFilterScope, columnFiltersReady, columnCostFieldsAllowed]);
  const [saved, setSaved] = useState(() => ({ scope: ruleScope, rules: new Map<string, string | null>() }));
  if (saved.scope !== ruleScope) setSaved({ scope: ruleScope, rules: new Map() });
  const containerRules = (itemName: string) => ({
    encoded: saved.scope === ruleScope ? (saved.rules.get(itemName) ?? null) : null,
    onChange: (encoded: string | null) =>
      setSaved((previous) => {
        if (previous.scope !== ruleScope) return previous;
        const rules = new Map(previous.rules);
        if (encoded === null) rules.delete(itemName);
        else rules.set(itemName, encoded);
        return { scope: ruleScope, rules };
      }),
  });
  const visible = filteredItems;
  return (
    <>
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
              {columnCostFieldsAllowed && <TableHead className="text-end">Total Cost</TableHead>}
              <TableHead>Supplier</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((item, index) => {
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
                    {columnCostFieldsAllowed && (
                      <TableCell className="text-end font-mono">{formatAmount(item.totalCost)}</TableCell>
                    )}
                    <TableCell className="text-sm text-muted-foreground">{supplierLabel(item)}</TableCell>
                  </TableRow>
                  {isExpanded && (
                    <TableRow className="bg-muted/30">
                      <TableCell colSpan={columnCostFieldsAllowed ? 5 : 4}>
                        <OtwContainerDetails
                          item={item}
                          itemIndex={index}
                          formatAmount={formatAmount}
                          ready={columnFiltersReady}
                          costFieldsAllowed={columnCostFieldsAllowed}
                          scope={columnFilterScope}
                          controlledRules={containerRules(item.stockItemName)}
                        />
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
              {columnCostFieldsAllowed && (
                <TableCell className="text-end font-mono" data-testid="text-summary-value">
                  {formatAmount(displayTotal)}
                </TableCell>
              )}
              <TableCell></TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden phone-land:block space-y-2">
        {visible.map((item, index) => {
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
                    {columnCostFieldsAllowed && (
                      <p className="text-sm font-mono font-semibold">{formatAmount(item.totalCost)}</p>
                    )}
                    <p className="text-xs text-muted-foreground font-mono">
                      {Math.round(item.totalQuantity).toLocaleString()} units
                    </p>
                  </div>
                </div>
              </div>
              {isExpanded && (
                <div className="ms-4 mt-1">
                  <OtwContainerDetails
                    item={item}
                    itemIndex={index}
                    formatAmount={formatAmount}
                    ready={columnFiltersReady}
                    costFieldsAllowed={columnCostFieldsAllowed}
                    scope={columnFilterScope}
                    controlledRules={containerRules(item.stockItemName)}
                  />
                </div>
              )}
            </div>
          );
        })}
        {/* Mobile total row */}
        <div className="bg-muted/40 rounded-xl px-4 py-3 flex justify-between items-center">
          <span className="text-sm font-semibold">Total ({uniqueItemCount} items)</span>
          <div className="text-end">
            {columnCostFieldsAllowed && <p className="text-sm font-mono font-semibold">{formatAmount(displayTotal)}</p>}
            <p className="text-xs text-muted-foreground font-mono">
              {Math.round(totalQuantity).toLocaleString()} units
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
