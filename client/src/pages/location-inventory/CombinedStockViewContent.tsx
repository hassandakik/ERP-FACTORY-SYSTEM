import {
  stockTableClass,
  stockHeaderClass,
  stockHeaderRowClass,
  stockNameHeaderClass,
  stockNumberHeaderClass,
  stockFooterClass,
} from "./stockViewPresentation";
import { DraftHeader, DraftCell, useDraftColumn } from "./mhd/MhdDraftEditor";
import { useContext } from "react";
import { MhdSales, SoldCell, SoldHeader } from "./mhd/MhdSales";
import { sumFinancialInventoryRows } from "@shared/financialErpStockValue";
// Extracted from ./CombinedStockView.tsx
import type { ReactNode } from "react";
import type { CombinedInventoryField } from "./combinedInventoryColumnFilters";
import type { CombinedStockViewProps } from "./CombinedStockViewTypes";
import { useCombinedStockViewState } from "./useCombinedStockViewState";
import { CombinedStockGroupRow, CombinedStockItemRow } from "./CombinedStockViewRows";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { type CombinedStockRow } from "@/pages/location-inventory/locationInventoryTypes";

export function CombinedStockViewContent({
  allStockGroupFilter,
  allStockSelectedRowIndex,
  filteredCombinedRows,
  formatAmount,
  mobileCards,
  renderColumnHeader,
  sortActive,
  openMovement,
  uniqueCategories,
  visibleLocations,
}: Pick<
  CombinedStockViewProps,
  "allStockGroupFilter" | "allStockSelectedRowIndex" | "filteredCombinedRows" | "formatAmount" | "openMovement"
> &
  Pick<ReturnType<typeof useCombinedStockViewState>, "mobileCards" | "uniqueCategories" | "visibleLocations"> & {
    renderColumnHeader: (field: CombinedInventoryField) => ReactNode;
    sortActive: boolean;
  }) {
  const draftColumn = useDraftColumn();
  const mhd = useContext(MhdSales);
  return (
    <MobileCardsTable {...mobileCards.tableProps} className={stockTableClass}>
      <CombinedStockHeadings {...{ renderColumnHeader, uniqueCategories, visibleLocations }} />
      <tbody className="divide-y divide-border">
        {(() => {
          const rows = [];
          let lastGroup = "";
          let rowIdx = 0;
          for (const row of filteredCombinedRows) {
            const currentIdx = rowIdx++;
            // Group separator when group changes
            if (!sortActive && !allStockGroupFilter && row.stockGroupName !== lastGroup) {
              lastGroup = row.stockGroupName;
              rows.push(
                <CombinedStockGroupRow
                  key={`group-${row.stockGroupName}`}
                  groupName={row.stockGroupName}
                  groupRows={filteredCombinedRows.filter((r) => r.stockGroupName === row.stockGroupName)}
                  colSpan={
                    mhd ? 8 + Number(draftColumn) : visibleLocations.length + 4 + Number(uniqueCategories.length > 0)
                  }
                  formatAmount={formatAmount}
                />
              );
            }
            rows.push(
              <CombinedStockItemRow
                key={row.stockItemId}
                row={row}
                rowIndex={currentIdx}
                isSelected={allStockSelectedRowIndex === currentIdx}
                showCategory={uniqueCategories.length > 0}
                visibleLocations={visibleLocations}
                openMovement={openMovement}
                formatAmount={formatAmount}
              />
            );
          }
          return rows;
        })()}
      </tbody>
      <CombinedStockFooter {...{ filteredCombinedRows, formatAmount, uniqueCategories, visibleLocations }} />
    </MobileCardsTable>
  );
}

function CombinedStockFooter({
  filteredCombinedRows,
  formatAmount,
  uniqueCategories,
  visibleLocations,
}: Pick<
  Parameters<typeof CombinedStockViewContent>[0],
  "filteredCombinedRows" | "formatAmount" | "uniqueCategories" | "visibleLocations"
>) {
  const { tNode } = useModuleTranslation(locationInventoryCatalog);
  const mhd = useContext(MhdSales);
  return (
    <tfoot>
      <tr className={stockFooterClass}>
        <td className="px-4 py-2.5 whitespace-nowrap sticky start-0 bg-muted/50 z-10">
          {tNode("location-inventory.totalItems", { count: filteredCombinedRows.length })}
        </td>
        {mhd ? (
          <>
            <td />
            <TotalQuantityCell filteredCombinedRows={filteredCombinedRows} />
            <DraftCell />
            <SoldCell rows={filteredCombinedRows} />
          </>
        ) : (
          <>
            {uniqueCategories.length > 0 && <td className="px-4 py-2.5" />}
            {visibleLocations.map((loc) => {
              const locTotal = filteredCombinedRows.reduce((s, r) => s + (r.qtyByLocationName[loc.name] || 0), 0);
              return (
                <td key={loc.name} className="px-4 py-2.5 text-end font-mono whitespace-nowrap text-muted-foreground">
                  {locTotal !== 0 ? (
                    <span className={locTotal < 0 ? "text-destructive-soft-foreground" : undefined}>
                      {formatNumber(locTotal, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                    </span>
                  ) : (
                    <span className="opacity-30">—</span>
                  )}
                </td>
              );
            })}
            <TotalQuantityCell filteredCombinedRows={filteredCombinedRows} />
            <td className="px-4 py-2.5 text-end font-mono whitespace-nowrap text-muted-foreground">—</td>
            <td className="px-4 py-2.5 text-end font-mono whitespace-nowrap">
              {formatAmount(sumFinancialInventoryRows(filteredCombinedRows))}
            </td>
          </>
        )}
      </tr>
    </tfoot>
  );
}

function TotalQuantityCell({ filteredCombinedRows }: { filteredCombinedRows: CombinedStockRow[] }) {
  return (
    <td className="px-4 py-2.5 text-end font-mono whitespace-nowrap border-s">
      {filteredCombinedRows
        .reduce((s, r) => s + r.totalQty, 0)
        .toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
    </td>
  );
}

function CombinedStockHeadings({
  renderColumnHeader,
  uniqueCategories,
  visibleLocations,
}: Pick<
  Parameters<typeof CombinedStockViewContent>[0],
  "renderColumnHeader" | "uniqueCategories" | "visibleLocations"
>) {
  const mhd = useContext(MhdSales);
  if (mhd)
    return (
      <thead className={stockHeaderClass}>
        <tr className={stockHeaderRowClass}>
          <th className={stockNameHeaderClass}>{renderColumnHeader("name")}</th>
          <th className={stockNumberHeaderClass}>{renderColumnHeader("avgCost")}</th>
          <th className={stockNumberHeaderClass}>{renderColumnHeader("totalQty")}</th>
          <DraftHeader />
          <SoldHeader />
        </tr>
      </thead>
    );
  return (
    <thead className={stockHeaderClass}>
      <tr className={stockHeaderRowClass}>
        <th className={stockNameHeaderClass}>{renderColumnHeader("name")}</th>
        {uniqueCategories.length > 0 && (
          <th className="text-start px-4 py-2.5 font-medium text-muted-foreground whitespace-nowrap">
            {renderColumnHeader("category")}
          </th>
        )}
        {visibleLocations.map((loc) => (
          <th key={loc.name} className={stockNumberHeaderClass}>
            {renderColumnHeader(`location:${loc.id}`)}
          </th>
        ))}
        <th className="text-end px-4 py-2.5 font-medium text-muted-foreground whitespace-nowrap border-s">
          {renderColumnHeader("totalQty")}
        </th>
        <th className={stockNumberHeaderClass}>{renderColumnHeader("avgCost")}</th>
        <th className={stockNumberHeaderClass}>{renderColumnHeader("totalValue")}</th>
        <SoldHeader />
        <DraftHeader />
      </tr>
    </thead>
  );
}
