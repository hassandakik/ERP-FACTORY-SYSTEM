import { Fragment } from "react";
import { ChevronDown, ChevronRight, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/formatNumber";
import type { useStockTransferOrderModel } from "./useStockTransferOrderModel";
import { activationProps } from "@/lib/keyboardActivation";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";

type Model = ReturnType<typeof useStockTransferOrderModel>;

type MatrixGroup = NonNullable<Model["summaryData"]>["stockGroups"][number];
type MatrixItem = MatrixGroup["items"][number];

function MatrixGroupRow({ group, model }: { group: MatrixGroup; model: Model }) {
  const { selectedLocations, toggleGroup, expandedGroups } = model;
  return (
    <tr
      className="border-b transition-colors cursor-pointer hover-elevate bg-muted/50"
      {...activationProps(
        voidAsync(() => toggleGroup(group.id)),
        { role: null }
      )}
      data-testid={`group-row-${group.id}`}
    >
      <td className="p-4 align-middle font-medium sticky start-0 bg-muted/50 z-20 border-e shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">
        <div className="flex items-center gap-2">
          {expandedGroups.has(group.id) ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
          )}
          {group.name}
          <Badge variant="secondary" className="text-xs">
            {group.items.length}
          </Badge>
        </div>
      </td>
      {selectedLocations.map((location) => {
        const quantity = group.locationData[location.id]?.quantity || 0;
        return (
          <td key={location.id} className="p-4 align-middle text-center font-mono text-sm">
            {quantity > 0 ? formatNumber(quantity, 0) : "-"}
          </td>
        );
      })}
    </tr>
  );
}

function MatrixItemRow({ item, model }: { item: MatrixItem; model: Model }) {
  const { selectedLocations, flatRowIndexById, focusedCell, setFocusedCell, handleCellClick } = model;
  const flatRowIndex = flatRowIndexById.get(item.id) ?? -1;
  return (
    <tr data-testid={`item-row-${item.id}`} className="border-b transition-colors hover:bg-muted/50 bg-background">
      <td className="p-4 align-middle ps-8 sticky start-0 bg-background z-20 border-e shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">
        <p className="text-sm">{item.name}</p>
      </td>
      {selectedLocations.map((location, colIndex) => {
        const quantity = item.locationData[location.id]?.quantity || 0;
        const hasStock = quantity > 0;
        const isFocused = focusedCell?.row === flatRowIndex && focusedCell?.col === colIndex;
        return (
          <td key={location.id} className="p-1 align-middle" data-focused={isFocused ? "true" : undefined}>
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                "w-full font-mono",
                hasStock && "hover:bg-primary/10 cursor-pointer",
                isFocused && "ring-2 ring-primary ring-offset-1"
              )}
              disabled={!hasStock}
              onClick={() => {
                setFocusedCell({ row: flatRowIndex, col: colIndex });
                void handleCellClick(item, location.id, location.name, quantity);
              }}
              data-testid={`cell-item-${item.id}-loc-${location.id}`}
            >
              {hasStock ? formatNumber(quantity, 0) : "-"}
            </Button>
          </td>
        );
      })}
    </tr>
  );
}

export function StockTransferOrderMatrix({ model }: { model: Model }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const {
    selectedLocations,
    setLocationDialogOpen,
    isLoading,
    matrixRef,
    handleMatrixKeyDown,
    summaryData,
    expandedGroups,
    sortedGroupItems,
  } = model;

  return (
    <Card className="hidden min-w-0 max-w-full md:block phone-land:hidden">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5" />
            <CardTitle className="text-base">{t("stock-transfer-order.inventoryMatrix")}</CardTitle>
          </div>
          <p className="text-xs text-muted-foreground">{t("stock-transfer-order.clickToFocusThen")}</p>
        </div>
      </CardHeader>
      <CardContent>
        {selectedLocations.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <MapPin className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>{t("stock-transfer-order.selectSourceLocationsTo")}</p>
            <Button variant="outline" className="mt-4" onClick={() => setLocationDialogOpen(true)}>
              {t("stock-transfer-order.selectLocations")}
            </Button>
          </div>
        ) : isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3, 4, 5].map((value) => (
              <Skeleton key={value} className="h-10 w-full" />
            ))}
          </div>
        ) : (
          <div
            ref={matrixRef}
            tabIndex={0}
            onKeyDown={handleMatrixKeyDown}
            className="max-h-(--workspace-table-max-height) min-w-0 max-w-full overflow-auto scrollbar-gutter-stable focus:outline-hidden focus:ring-2 focus:ring-primary focus:ring-offset-2 rounded-md border"
          >
            <table className="w-full caption-bottom text-sm border-collapse">
              <thead className="[&_tr]:border-b sticky top-0 z-30">
                <tr className="border-b">
                  <th className="h-12 px-4 text-start align-middle font-medium text-muted-foreground min-w-[200px] sticky top-0 start-0 bg-muted z-50 border-e shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">
                    {t("stock-transfer-order.item")}
                  </th>
                  {selectedLocations.map((location) => (
                    <th
                      key={location.id}
                      className="h-12 px-4 text-center align-middle font-medium text-muted-foreground min-w-[100px] sticky top-0 bg-muted z-40"
                    >
                      {location.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="[&_tr:last-child]:border-0">
                {summaryData?.stockGroups.map((group) => (
                  <Fragment key={group.id}>
                    <MatrixGroupRow group={group} model={model} />
                    {expandedGroups.has(group.id) &&
                      (sortedGroupItems.get(group.id) ?? []).map((item) => (
                        <MatrixItemRow key={item.id} item={item} model={model} />
                      ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
