import { DraftCell, useDraftColumn } from "./mhd/MhdDraftEditor";
import { useContext } from "react";
import { MhdSales, SoldCell } from "./mhd/MhdSales";
import { Card } from "@/components/ui/card";
import type { InventoryItem, StockGroupSummary, StockMovementItem } from "./locationInventoryTypes";
import { locationQuantityTotal } from "./locationItemHeaders";
import {
  LocationInventoryItemMobileHeaders,
  LocationInventoryItemTableHead,
  type RenderItemColumnHeader,
} from "./LocationInventoryItemTableHead";
import { useMobileCardTable } from "@/components/ui/mobile-card-table";
import { useMemo } from "react";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { InventoryTableRow } from "./InventoryTableRow";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

interface InventoryTableProps {
  openMovement?: (item: StockMovementItem) => void;
  renderColumnHeader?: RenderItemColumnHeader;
  filteredLabel?: boolean;
  filteredStockItems: InventoryItem[];
  showMovement: boolean;
  openingInventoryMap: Map<number, number>;
  selectedRowIndex: number;
  setSelectedRowIndex: (idx: number) => void;
  navigate: (path: string) => void;
  formatAmount: (amt: number) => string;
  canViewCost: boolean;
  itemSearchTerm: string;
  inventory: InventoryItem[];
  selectedGroup: StockGroupSummary | null;
}

/** The sales, Beirut stock and draft columns, each shown only for some companies. */
function useInventoryColumnCount(canViewCost: boolean, showMovement: boolean) {
  const mhd = useContext(MhdSales);
  const draft = useDraftColumn();
  return mhd ? 7 + Number(canViewCost) + Number(draft) : inventoryColSpan(canViewCost, showMovement);
}

export function InventoryTable({
  openMovement,
  renderColumnHeader,
  filteredLabel = false,
  filteredStockItems,
  showMovement,
  openingInventoryMap,
  selectedRowIndex,
  setSelectedRowIndex,
  navigate,
  formatAmount,
  canViewCost,
  itemSearchTerm,
  inventory,
  selectedGroup,
}: InventoryTableProps) {
  const { tNode } = useModuleTranslation(locationInventoryCatalog);
  const mobileCards = useMobileCardTable();
  const mhd = useContext(MhdSales);
  const colSpan = useInventoryColumnCount(canViewCost, showMovement);
  const groupItemCount = useMemo(
    () => (selectedGroup ? inventory.filter((i) => i.stockGroupId === selectedGroup.groupId).length : 0),
    [inventory, selectedGroup]
  );
  const renderRow = (item: InventoryItem, index: number) => (
    <InventoryTableRow
      key={item.inventoryId ?? `si-${item.stockItemId}`}
      item={item}
      index={index}
      isSelected={index === selectedRowIndex}
      showMovement={showMovement}
      openingInventoryMap={openingInventoryMap}
      onSelect={setSelectedRowIndex}
      openMovement={openMovement}
      navigate={navigate}
      formatAmount={formatAmount}
      canViewCost={canViewCost}
      exactQuantity={Boolean(renderColumnHeader)}
    />
  );
  return (
    <Card className="overflow-hidden rounded-2xl border border-brand-soft-border bg-card shadow-sm">
      {mobileCards.cards && renderColumnHeader && <LocationInventoryItemMobileHeaders render={renderColumnHeader} />}
      <div className="overflow-x-auto">
        <table
          {...mobileCards.tableProps}
          className={`w-full border-collapse text-sm ${mhd ? "sm:min-w-[1000px]" : "sm:min-w-[620px]"}`}
        >
          <LocationInventoryItemTableHead
            showMovement={showMovement}
            canViewCost={canViewCost}
            renderColumnHeader={renderColumnHeader}
          />
          {filteredStockItems.length === 0 ? (
            <NoInventoryRows colSpan={colSpan} filteredLabel={filteredLabel} itemSearchTerm={itemSearchTerm} />
          ) : mhd ? (
            <tbody>{filteredStockItems.map(renderRow)}</tbody>
          ) : (
            <DirectoryChunks
              table
              columns={colSpan}
              count={filteredStockItems.length}
              render={(start, end) =>
                filteredStockItems.slice(start, end).map((item, offset) => renderRow(item, start + offset))
              }
            />
          )}
          <InventoryFooter
            {...{
              filteredStockItems,
              openingInventoryMap,
              filteredLabel,
              showMovement,
              renderColumnHeader,
              canViewCost,
              formatAmount,
            }}
          />
        </table>
      </div>
      {filteredStockItems.length > 0 && selectedGroup && (
        <div className="border-t border-border/60 px-4 py-3 text-xs text-muted-foreground">
          {tNode("location-inventory.showingOfItems", { count: filteredStockItems.length, groupItemCount })}
        </div>
      )}
    </Card>
  );
}

function InventoryFooter({
  filteredStockItems,
  openingInventoryMap,
  filteredLabel,
  showMovement,
  renderColumnHeader,
  canViewCost,
  formatAmount,
}: Pick<
  InventoryTableProps,
  | "filteredStockItems"
  | "openingInventoryMap"
  | "filteredLabel"
  | "showMovement"
  | "renderColumnHeader"
  | "canViewCost"
  | "formatAmount"
>) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const mhd = useContext(MhdSales);
  const totals = useInventoryTotals(filteredStockItems, openingInventoryMap);
  if (!filteredStockItems.length) return null;
  const renderMovementCells = () =>
    showMovement && !mhd ? (
      <>
        <td className="px-3 text-end font-mono font-bold text-muted-foreground">
          {Math.floor(totals.opening).toLocaleString()} BL
        </td>
        <td className="px-3 text-end font-mono font-bold">{Math.floor(totals.closing).toLocaleString()} BL</td>
        <td className="px-3 text-end font-mono font-bold">
          {`${totals.movement > 0 ? "+" : ""}${Math.floor(totals.movement).toLocaleString()} BL`}
        </td>
      </>
    ) : (
      <td className="px-3 text-end font-mono font-bold">
        {renderColumnHeader
          ? formatNumber(locationQuantityTotal(filteredStockItems), { maximumFractionDigits: 6 })
          : Math.floor(totals.closing).toLocaleString()}
        <span className="ms-3">BL</span>
      </td>
    );
  return (
    <tfoot className="border-t-2 border-brand-soft-border bg-brand-soft/70 font-semibold">
      <tr className="h-12">
        <td className="px-3 font-bold">
          {filteredLabel ? t("location-inventory.filteredTotal") : t("location-inventory.total")}
        </td>
        {mhd ? (
          <>
            {canViewCost && <td />}
            {renderMovementCells()}
            <DraftCell />
            <SoldCell rows={filteredStockItems} />
          </>
        ) : (
          <>
            <td className="px-3"></td>
            {renderMovementCells()}
            {canViewCost && (
              <>
                <td className="px-3"></td>
                <td className="px-3 text-end font-mono font-bold">{formatAmount(totals.value)}</td>
              </>
            )}
          </>
        )}
      </tr>
    </tfoot>
  );
}

function NoInventoryRows({
  colSpan,
  filteredLabel,
  itemSearchTerm,
}: {
  colSpan: number;
  filteredLabel: boolean;
  itemSearchTerm: string;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <tbody>
      <tr>
        <td colSpan={colSpan} className="text-center py-8 text-muted-foreground">
          {filteredLabel
            ? t("location-inventory.noItemsMatchThese")
            : itemSearchTerm
              ? t("location-inventory.noItemsFoundMatching")
              : t("location-inventory.noItemsInThis2")}
        </td>
      </tr>
    </tbody>
  );
}

/** Columns in the desktop table: item and category, plus movement and cost columns when shown. */
function inventoryColSpan(canViewCost: boolean, showMovement: boolean) {
  return 3 + (showMovement ? 2 : 0) + (canViewCost ? 2 : 0);
}

function useInventoryTotals(
  filteredStockItems: InventoryTableProps["filteredStockItems"],
  openingInventoryMap: InventoryTableProps["openingInventoryMap"]
) {
  // Footer totals are summed once per data change, in the same order as before.
  return useMemo(() => {
    let opening = 0;
    let closing = 0;
    let movement = 0;
    let value = 0;
    for (const item of filteredStockItems) {
      const qty = parseFloat(item.quantity || "0");
      const open = openingInventoryMap.get(item.stockItemId) || 0;
      opening += open;
      closing += qty;
      movement = movement + qty - open;
      value += qty * parseFloat(item.averageRate || "0");
    }
    return { opening, closing, movement, value };
  }, [filteredStockItems, openingInventoryMap]);
}
