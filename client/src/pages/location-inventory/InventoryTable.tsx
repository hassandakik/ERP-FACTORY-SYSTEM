import { Card } from "@/components/ui/card";
import type { InventoryItem, StockGroupSummary } from "./locationInventoryTypes";
import { locationQuantityTotal } from "./locationItemHeaders";
import {
  LocationInventoryItemMobileHeaders,
  LocationInventoryItemTableHead,
  type RenderItemColumnHeader,
} from "./LocationInventoryItemTableHead";
import { useMobileCardTable } from "@/components/ui/mobile-card-table";
import { InventoryTableRow } from "./InventoryTableRow";

interface InventoryTableProps {
  stockQueryEnabled?: boolean;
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

export function InventoryTable({
  stockQueryEnabled = false,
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
  const mobileCards = useMobileCardTable();
  return (
    <Card className="overflow-hidden rounded-2xl border border-violet-200/60 bg-card shadow-sm dark:border-violet-400/20">
      {mobileCards.cards && renderColumnHeader && <LocationInventoryItemMobileHeaders render={renderColumnHeader} />}
      <div className="overflow-x-auto">
        <table {...mobileCards.tableProps} className="w-full border-collapse text-sm sm:min-w-[620px]">
          <LocationInventoryItemTableHead
            showMovement={showMovement}
            canViewCost={canViewCost}
            renderColumnHeader={renderColumnHeader}
          />
          <tbody>
            {filteredStockItems.length === 0 ? (
              <tr>
                <td
                  colSpan={canViewCost ? (showMovement ? 7 : 5) : showMovement ? 5 : 3}
                  className="text-center py-8 text-muted-foreground"
                >
                  {filteredLabel
                    ? "No items match these filters"
                    : itemSearchTerm
                      ? "No items found matching your search"
                      : "No items in this group"}
                </td>
              </tr>
            ) : (
              filteredStockItems.map((item, index) => (
                <InventoryTableRow
                  key={item.inventoryId ?? `si-${item.stockItemId}`}
                  item={item}
                  index={index}
                  isSelected={index === selectedRowIndex}
                  showMovement={showMovement}
                  openingInventoryMap={openingInventoryMap}
                  onSelect={setSelectedRowIndex}
                  stockQueryEnabled={stockQueryEnabled}
                  navigate={navigate}
                  formatAmount={formatAmount}
                  canViewCost={canViewCost}
                  exactQuantity={Boolean(renderColumnHeader)}
                />
              ))
            )}
          </tbody>
          {filteredStockItems.length > 0 && (
            <tfoot className="border-t-2 border-violet-200/60 bg-violet-50/70 font-semibold dark:border-violet-400/20 dark:bg-violet-950/30">
              <tr className="h-12">
                <td className="px-3 font-bold">{filteredLabel ? "Filtered total" : "Total"}</td>
                <td className="px-3"></td>
                {showMovement ? (
                  <>
                    <td className="px-3 text-right font-mono font-bold text-muted-foreground">
                      {Math.floor(
                        filteredStockItems.reduce(
                          (sum, item) => sum + (openingInventoryMap.get(item.stockItemId) || 0),
                          0
                        )
                      ).toLocaleString()}{" "}
                      BL
                    </td>
                    <td className="px-3 text-right font-mono font-bold">
                      {Math.floor(
                        filteredStockItems.reduce((sum, item) => sum + parseFloat(item.quantity || "0"), 0)
                      ).toLocaleString()}{" "}
                      BL
                    </td>
                    <td className="px-3 text-right font-mono font-bold">
                      {(() => {
                        const tot = filteredStockItems.reduce(
                          (sum, item) =>
                            sum + parseFloat(item.quantity || "0") - (openingInventoryMap.get(item.stockItemId) || 0),
                          0
                        );
                        return `${tot > 0 ? "+" : ""}${Math.floor(tot).toLocaleString()} BL`;
                      })()}
                    </td>
                  </>
                ) : (
                  <td className="px-3 text-right font-mono font-bold">
                    {renderColumnHeader
                      ? locationQuantityTotal(filteredStockItems).toLocaleString(undefined, {
                          maximumFractionDigits: 6,
                        })
                      : Math.floor(
                          filteredStockItems.reduce((sum, item) => sum + parseFloat(item.quantity || "0"), 0)
                        ).toLocaleString()}
                    <span className="ml-3">BL</span>
                  </td>
                )}
                {canViewCost && (
                  <>
                    <td className="px-3"></td>
                    <td className="px-3 text-right font-mono font-bold">
                      {formatAmount(
                        filteredStockItems.reduce(
                          (sum, item) => sum + parseFloat(item.quantity || "0") * parseFloat(item.averageRate || "0"),
                          0
                        )
                      )}
                    </td>
                  </>
                )}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {filteredStockItems.length > 0 && selectedGroup && (
        <div className="border-t border-border/60 px-4 py-3 text-xs text-muted-foreground">
          Showing {filteredStockItems.length} of{" "}
          {inventory.filter((i) => i.stockGroupId === selectedGroup.groupId).length} items
        </div>
      )}
    </Card>
  );
}
