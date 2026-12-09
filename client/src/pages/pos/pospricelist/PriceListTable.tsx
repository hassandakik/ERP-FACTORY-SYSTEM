/**
 * Price list body: stats pills, the item table with its inline price editor,
 * and the empty/loading/error states.
 *
 * Split out of POSPriceList.tsx unchanged — cost columns stay behind the same
 * privileged/non-POS gate, All mode still renders one editable column per
 * visible master, and single-location mode keeps the "base" price badge.
 */
import { useState } from "react";
import { AlertCircle, Layers, MapPin } from "lucide-react";
import { useLocation } from "wouter";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import { StockMovementDialog } from "@/pages/location-inventory/StockMovementDialog";
import { formatQty } from "./utils";
import type {
  StockMovementItem,
  StockMovementMonth,
  StockMovementPeriod,
} from "@/pages/location-inventory/locationInventoryTypes";
import type { PosPriceListModel } from "./usePosPriceListModel";
import { MasterPriceCells, SingleLocationPriceCell, StatsBar, EmptyState } from "./PriceListTableParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

function ItemsTable({ model }: { model: PosPriceListModel }) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const {
    isAllMode,
    showCostPrice,
    canEditPrices: canEdit,
    formatAmount,
    filteredItems,
    locationPricedList,
    masters,
    selectedLocationId,
    selectedLocation,
    columnHeaders,
    columnSourceItems,
  } = model;
  const [, navigate] = useLocation();
  const [stockMovementOpen, setStockMovementOpen] = useState(false);
  const [stockMovementItem, setStockMovementItem] = useState<StockMovementItem | null>(null);
  const [stockMovementPeriod, setStockMovementPeriod] = useState<StockMovementPeriod>(() =>
    getDefaultPeriodValue("this_month")
  );
  const [drillMonth, setDrillMonth] = useState<StockMovementMonth | null>(null);

  const openItemHistory = (stockItemId: number, stockItemName: string) => {
    setStockMovementItem({
      stockItemId,
      stockItemName,
      locationId: isAllMode ? null : selectedLocationId,
      locationName: isAllMode ? null : (selectedLocation?.name ?? null),
    });
    setDrillMonth(null);
    setStockMovementOpen(true);
  };

  return (
    <>
      <div className="rounded-xl border max-sm:border-0">
        {columnHeaders.active && (
          <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
            <span>
              {tNode("pos.priceListTable.showingOfToolbarMatchedItemsPrice", {
                count: filteredItems.length,
                count2: columnSourceItems.length,
              })}
            </span>
            <button type="button" className="underline" onClick={columnHeaders.clear}>
              {t("pos.priceListTable.clearColumnFilters")}
            </button>
          </div>
        )}
        <div
          className="flex flex-wrap gap-1 border-b px-3 py-2 sm:hidden"
          aria-label={t("pos.priceListTable.posPriceListColumnFilters")}
        >
          {(["item", "quantity"] as const).map((field) => columnHeaders.render(field, "mobile"))}
        </div>
        <Table mobileLayout="cards">
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="text-xs">
                <span className="sm:hidden">{t("pos.priceListTable.itemName")}</span>
                <span className="hidden sm:inline">{columnHeaders.render("item", "desktop")}</span>
              </TableHead>
              {showCostPrice && (
                <TableHead className="text-xs text-right hidden sm:table-cell w-32">
                  {t("pos.priceListTable.costPrice")}
                </TableHead>
              )}
              {showCostPrice && (
                <TableHead className="text-xs text-right hidden sm:table-cell w-32">
                  {t("pos.priceListTable.offloadingCost")}
                </TableHead>
              )}

              {/* All-mode: one column per visible master */}
              {isAllMode &&
                model.visibleMasters.map((m) => (
                  <TableHead key={m.id} className="text-xs text-right w-40">
                    {m.name}
                  </TableHead>
                ))}

              {isAllMode && (
                <TableHead className="text-xs text-right w-32">
                  <span className="sm:hidden">{t("pos.priceListTable.totalQty")}</span>
                  <span className="hidden sm:inline">{columnHeaders.render("quantity", "desktop")}</span>
                </TableHead>
              )}

              {/* Actual sales history for the selected location and date range. */}
              {!isAllMode && (
                <TableHead className="text-xs text-right w-32">{t("pos.priceListTable.highestPriceSold")}</TableHead>
              )}
              {!isAllMode && (
                <TableHead className="text-xs text-right w-32">{t("pos.priceListTable.lowestPriceSold")}</TableHead>
              )}
              {!isAllMode && (
                <TableHead className="text-xs text-right w-28">{t("pos.priceListTable.qtySold")}</TableHead>
              )}

              {/* Single-location mode: one editable Selling Price column */}
              {!isAllMode && (
                <TableHead className="text-xs text-right w-48">{t("pos.priceListTable.sellingPrice")}</TableHead>
              )}

              {!isAllMode && (
                <TableHead className="text-xs text-right hidden sm:table-cell w-28">
                  {columnHeaders.render("quantity", "desktop")}
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredItems.map((item) => (
              <TableRow
                key={item.stockItemId}
                data-testid={`row-price-${item.stockItemId}`}
                className={cn(
                  canEdit && !isAllMode && "group",
                  model.isItemUnpriced(item) && "bg-amber-50/50 dark:bg-amber-950/20"
                )}
              >
                <TableCell data-mobile-cell="title">
                  <button
                    type="button"
                    onClick={() => openItemHistory(item.stockItemId, item.name)}
                    className="font-medium text-left text-primary hover:underline cursor-pointer"
                    data-testid={`link-price-history-${item.stockItemId}`}
                    title={t("pos.priceListTable.viewStockMovementHistory")}
                  >
                    {item.name}
                  </button>
                </TableCell>

                {showCostPrice && (
                  <TableCell
                    className="text-right hidden sm:table-cell text-sm tabular-nums text-muted-foreground"
                    data-testid={`text-cost-${item.stockItemId}`}
                  >
                    {item.costPrice && parseFloat(item.costPrice) > 0 ? formatAmount(parseFloat(item.costPrice)) : "—"}
                  </TableCell>
                )}
                {showCostPrice && (
                  <TableCell
                    className="text-right hidden sm:table-cell text-sm tabular-nums text-muted-foreground"
                    data-testid={`text-offloading-cost-${item.stockItemId}`}
                  >
                    {(() => {
                      const total = parseFloat(item.costPrice ?? "0") + parseFloat(item.offloadingCost ?? "0");
                      return total > 0 ? formatAmount(total) : "—";
                    })()}
                  </TableCell>
                )}

                {/* All-mode: editable price per visible master location */}
                {isAllMode && <MasterPriceCells model={model} item={item} />}

                {isAllMode && (
                  <TableCell
                    className="text-right text-sm text-muted-foreground tabular-nums"
                    data-testid={`text-total-qty-${item.stockItemId}`}
                  >
                    {formatQty(item.totalQuantity ?? "0")}
                  </TableCell>
                )}

                {/* Read-only historical prices and quantity, before the current editable price. */}
                {!isAllMode && (
                  <TableCell
                    className="text-right text-sm tabular-nums"
                    data-testid={`text-highest-sold-${item.stockItemId}`}
                  >
                    {item.highestPriceSold == null ? "—" : formatAmount(Number(item.highestPriceSold))}
                  </TableCell>
                )}
                {!isAllMode && (
                  <TableCell
                    className="text-right text-sm tabular-nums"
                    data-testid={`text-lowest-sold-${item.stockItemId}`}
                  >
                    {item.lowestPriceSold == null ? "—" : formatAmount(Number(item.lowestPriceSold))}
                  </TableCell>
                )}
                {!isAllMode && (
                  <TableCell
                    className="text-right text-sm tabular-nums"
                    data-testid={`text-qty-sold-${item.stockItemId}`}
                  >
                    {formatQty(item.qtySold ?? "0")}
                  </TableCell>
                )}

                {/* Single-location mode: editable Selling Price */}
                {!isAllMode && <SingleLocationPriceCell model={model} item={item} />}

                {!isAllMode && (
                  <TableCell
                    className="text-right hidden sm:table-cell text-sm text-muted-foreground tabular-nums"
                    data-testid={`text-qty-${item.stockItemId}`}
                  >
                    {formatQty(item.quantity)}
                  </TableCell>
                )}
              </TableRow>
            ))}
            {filteredItems.length === 0 && (
              <TableRow>
                <TableCell colSpan={12} className="py-8 text-center text-sm text-muted-foreground">
                  {t("pos.priceListTable.noPriceListItemsMatchThese")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <p className="text-xs text-muted-foreground text-right mt-2" data-testid="text-item-count">
        {tNode("pos.priceListTable.showingOfItems", { count: filteredItems.length, count2: locationPricedList.length })}
        {canEdit && (
          <span className="ml-1">
            {t("pos.priceListTable.clickAnyPriceToEditIt")}
            {isAllMode && masters.length > 0 ? " (cascades to followers)" : ""}
          </span>
        )}
      </p>

      <StockMovementDialog
        stockMovementOpen={stockMovementOpen}
        setStockMovementOpen={setStockMovementOpen}
        stockMovementItem={stockMovementItem}
        setStockMovementItem={setStockMovementItem}
        stockMovementPeriod={stockMovementPeriod}
        setStockMovementPeriod={setStockMovementPeriod}
        drillMonth={drillMonth}
        setDrillMonth={setDrillMonth}
        formatAmount={formatAmount}
        navigate={navigate}
      />
    </>
  );
}

export function PriceListBody({ model }: { model: PosPriceListModel }) {
  const { t } = useModuleTranslation(posCatalog);

  const { selectedLocationId, locationsLoading, isError, error, isLoading, isAllMode, masters, columnSourceItems } =
    model;
  const noMasters = isAllMode && masters.length === 0;
  return (
    <div className="flex-1 overflow-hidden p-4">
      {!selectedLocationId && !locationsLoading && (
        <div className="flex flex-col items-center justify-center h-full text-center gap-3 text-muted-foreground">
          <MapPin className="w-12 h-12 opacity-25" />
          <div>
            <p className="text-base font-medium">{t("pos.priceListTable.selectALocation")}</p>
            <p className="text-sm mt-1 opacity-70 hidden sm:block">
              {t("pos.priceListTable.chooseALocationFromThePanel")}
            </p>
            <p className="text-sm mt-1 opacity-70 sm:hidden">{t("pos.priceListTable.tapALocationAboveToView")}</p>
          </div>
        </div>
      )}

      {isError && (
        <Alert variant="destructive">
          <AlertCircle className="w-4 h-4" />
          <AlertDescription>{(error as Error)?.message || "Failed to load price list."}</AlertDescription>
        </Alert>
      )}

      {selectedLocationId && isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      )}

      {selectedLocationId && !isLoading && !isError && (
        <>
          {/* No-masters notice in All mode */}
          {noMasters && (
            <Alert>
              <Layers className="w-4 h-4" />
              <AlertDescription>{t("pos.priceListTable.noPriceGroupsConfiguredGoTo")}</AlertDescription>
            </Alert>
          )}

          <StatsBar model={model} />

          {columnSourceItems.length === 0 && !noMasters ? (
            <EmptyState model={model} />
          ) : columnSourceItems.length > 0 ? (
            <ItemsTable model={model} />
          ) : null}
        </>
      )}
    </div>
  );
}
