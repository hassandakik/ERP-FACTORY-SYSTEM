import { supplierLabel, stockOtwColumns } from "./stockOtwColumnHeaders";
import { OtwItemSummaryRow } from "./OtwItemSummaryRow";
import { OtwContainerDetails } from "./OtwContainerDetails";
// Extracted from ./StockOTWContent.tsx
import { Fragment, useState } from "react";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useStockOTWContentState } from "./useStockOTWContentState";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockotwCatalog } from "@/i18n/catalog/stockotw";
import { type GroupedStockItem } from "@/lib/stockOtwWirePayload";

type ContentState = ReturnType<typeof useStockOTWContentState>;

export function StockOTWContentContent({
  cardLayout,
  columnRules,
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
  | "columnRules"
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
> & { cardLayout: boolean }) {
  const { tNode } = useModuleTranslation(stockotwCatalog);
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
        <Table mobileLayout="scroll">
          <OtwTableHeader
            costFieldsAllowed={columnCostFieldsAllowed}
            renderFilter={columnFiltersReady && !cardLayout ? columnRules.render : undefined}
          />
          <TableBody>
            {visible.map((item, index) => {
              const isExpanded = expandedItems.has(item.stockItemName);
              return (
                <Fragment key={item.stockItemName}>
                  <OtwItemSummaryRow
                    item={item}
                    index={index}
                    isExpanded={isExpanded}
                    onToggle={() => toggleItemExpanded(item.stockItemName)}
                    costFieldsAllowed={columnCostFieldsAllowed}
                    formatAmount={formatAmount}
                  />
                  {isExpanded && (
                    <TableRow className="bg-muted/30">
                      <TableCell colSpan={columnCostFieldsAllowed ? 8 : 7}>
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
              <TableCell colSpan={3}>{tNode("stockotw.totalItems3", { uniqueItemCount })}</TableCell>
              <TableCell className="text-end font-mono" data-testid="text-summary-quantity">
                {Math.round(totalQuantity).toLocaleString()}
              </TableCell>
              <TableCell />
              <TableCell />
              {columnCostFieldsAllowed && (
                <TableCell className="text-end font-mono" data-testid="text-summary-value">
                  {formatAmount(displayTotal)}
                </TableCell>
              )}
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
                    <MobileItemSummary item={item} index={index} />
                  </div>
                  <div className="text-end shrink-0">
                    {columnCostFieldsAllowed && (
                      <p className="text-sm font-mono font-semibold">{formatAmount(item.totalCost)}</p>
                    )}
                    <p className="text-xs text-muted-foreground font-mono">
                      {tNode("stockotw.units2", { round: Math.round(item.totalQuantity).toLocaleString() })}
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
          <span className="text-sm font-semibold">{tNode("stockotw.totalItems3", { uniqueItemCount })}</span>
          <div className="text-end">
            {columnCostFieldsAllowed && <p className="text-sm font-mono font-semibold">{formatAmount(displayTotal)}</p>}
            <p className="text-xs text-muted-foreground font-mono">
              {tNode("stockotw.units2", { round: Math.round(totalQuantity).toLocaleString() })}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

function MobileItemSummary({ item, index }: { item: GroupedStockItem; index: number }) {
  const { tNode } = useModuleTranslation(stockotwCatalog);
  return (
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
        {tNode("stockotw.containers2", {
          count: Number(item.containerCount),
          containerCount: item.containerCount,
          supplierLabel: supplierLabel(item),
        })}
      </div>
    </div>
  );
}

function OtwTableHeader({
  costFieldsAllowed,
  renderFilter,
}: {
  costFieldsAllowed: boolean;
  renderFilter?: ContentState["columnRules"]["render"];
}) {
  const { t } = useModuleTranslation(stockotwCatalog);
  const { fields, labels } = stockOtwColumns(costFieldsAllowed);
  return (
    <TableHeader className="bg-muted">
      <TableRow>
        <TableHead className="w-10 ps-4">
          <span className="sr-only">{t("stockotw.details")}</span>
        </TableHead>
        {fields.map((field) => (
          <TableHead
            key={field}
            className={field === "qty" || field === "containers" || field === "cost" ? "text-end" : undefined}
          >
            {renderFilter ? renderFilter(field, "desktop") : labels[field]}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}
