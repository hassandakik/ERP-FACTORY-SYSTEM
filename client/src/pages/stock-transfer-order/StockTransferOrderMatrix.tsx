import { ChevronDown, ChevronRight, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatQuantity } from "@/lib/format";
import type { useStockTransferOrderModel } from "./useStockTransferOrderModel";
import { activationProps } from "@/lib/keyboardActivation";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

type Model = ReturnType<typeof useStockTransferOrderModel>;

type MatrixGroup = NonNullable<Model["summaryData"]>["stockGroups"][number];
type MatrixItem = MatrixGroup["items"][number];

type Line = { kind: "group"; group: MatrixGroup } | { kind: "item"; item: MatrixItem };

const NAME_COLUMN_CLASS = "sticky start-0 border-e shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]";

function MatrixGroupName({ group, expanded }: { group: MatrixGroup; expanded: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
      {group.name}
      <Badge variant="secondary" className="text-xs">
        {group.items.length}
      </Badge>
    </div>
  );
}

/** One item's stock in one place; it opens the quantity picker. */
function MatrixQuantityButton({ item, colIndex, model }: { item: MatrixItem; colIndex: number; model: Model }) {
  const { selectedLocations, flatRowIndexById, setFocusedCell, handleCellClick } = model;
  const location = selectedLocations[colIndex];
  const quantity = item.locationData[location.id]?.quantity || 0;
  const hasStock = quantity > 0;
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn(
        "w-full font-mono",
        hasStock && "hover:bg-primary/10 cursor-pointer",
        isFocusedCell(model, item, colIndex) && "ring-2 ring-primary ring-offset-1"
      )}
      disabled={!hasStock}
      onClick={() => {
        setFocusedCell({ row: flatRowIndexById.get(item.id) ?? -1, col: colIndex });
        void handleCellClick(item, location.id, location.name, quantity);
      }}
      data-testid={`cell-item-${item.id}-loc-${location.id}`}
    >
      {hasStock ? formatQuantity(quantity, 0) : "-"}
    </Button>
  );
}

function isFocusedCell({ flatRowIndexById, focusedCell }: Model, item: MatrixItem, colIndex: number) {
  return focusedCell?.row === (flatRowIndexById.get(item.id) ?? -1) && focusedCell.col === colIndex;
}

/** Stock items down, places across. The surrounding box holds the focus, so the arrow keys move between cells. */
function MatrixTable({ model }: { model: Model }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const { selectedLocations, summaryData, expandedGroups, sortedGroupItems, toggleGroup } = model;
  const lines = (summaryData?.stockGroups ?? []).flatMap((group): Line[] => [
    { kind: "group", group },
    ...(expandedGroups.has(group.id)
      ? (sortedGroupItems.get(group.id) ?? []).map((item): Line => ({ kind: "item", item }))
      : []),
  ]);
  const columns: DataTableColumn<Line>[] = [
    {
      id: "item",
      header: t("stock-transfer-order.item"),
      headerClassName: cn(NAME_COLUMN_CLASS, "z-50 h-12 min-w-[200px] bg-muted px-4 sm:h-12 sm:px-4"),
      className: (line) =>
        cn(
          NAME_COLUMN_CLASS,
          "z-20 p-4 text-sm sm:px-4 sm:py-4",
          line.kind === "group" ? "bg-muted/50 font-medium" : "bg-background ps-8 sm:ps-8"
        ),
      cell: (line) =>
        line.kind === "group" ? (
          <MatrixGroupName group={line.group} expanded={expandedGroups.has(line.group.id)} />
        ) : (
          line.item.name
        ),
    },
    ...selectedLocations.map((location, colIndex): DataTableColumn<Line> => ({
      id: `location-${location.id}`,
      header: location.name,
      align: "center",
      headerClassName: "h-12 min-w-[100px] bg-muted px-4 sm:h-12 sm:px-4",
      className: (line) => (line.kind === "group" ? "p-4 font-mono text-sm sm:px-4 sm:py-4" : "p-1 sm:p-1"),
      cellProps: (line) => ({
        "data-focused": line.kind === "item" && isFocusedCell(model, line.item, colIndex) ? "true" : undefined,
      }),
      cell: (line) => {
        if (line.kind === "item") return <MatrixQuantityButton item={line.item} colIndex={colIndex} model={model} />;
        const quantity = line.group.locationData[location.id]?.quantity || 0;
        return quantity > 0 ? formatQuantity(quantity, 0) : "-";
      },
    })),
  ];
  return (
    <DataTable
      columns={columns}
      rows={lines}
      rowKey={(line) => (line.kind === "group" ? `group-${line.group.id}` : `item-${line.item.id}`)}
      rowProps={(line) =>
        line.kind === "group"
          ? {
              className: "cursor-pointer hover-elevate bg-muted/50",
              ...activationProps<HTMLTableRowElement>(
                voidAsync(() => toggleGroup(line.group.id)),
                { role: null }
              ),
              "data-testid": `group-row-${line.group.id}`,
            }
          : { className: "hover:bg-muted/50 bg-background", "data-testid": `item-row-${line.item.id}` }
      }
      emptyMessage=""
      virtualize={false}
      mobileLayout="scroll"
      wrapperClassName="max-h-(--workspace-table-max-height) overflow-auto scrollbar-gutter-stable"
    />
  );
}

export function StockTransferOrderMatrix({ model }: { model: Model }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const { selectedLocations, setLocationDialogOpen, isLoading, matrixRef, handleMatrixKeyDown } = model;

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
            className="min-w-0 max-w-full rounded-md focus:outline-hidden focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            <MatrixTable model={model} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
