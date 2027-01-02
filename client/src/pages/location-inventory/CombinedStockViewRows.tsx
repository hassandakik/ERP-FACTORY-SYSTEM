import { DraftCell } from "./mhd/MhdDraftEditor";
import { useContext } from "react";
import { MhdName, MhdSales, SoldCell } from "./mhd/MhdSales";
import { sumFinancialInventoryRows } from "@shared/financialErpStockValue";
// Extracted from ./CombinedStockViewContent.tsx
import { StockGroupHeading } from "./stockViewPresentation";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { CombinedStockViewProps } from "./CombinedStockViewTypes";
import type { useCombinedStockViewState } from "./useCombinedStockViewState";
import { activationProps } from "@/lib/keyboardActivation";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { type CombinedStockRow } from "@/pages/location-inventory/locationInventoryTypes";

type CombinedRow = CombinedStockViewProps["filteredCombinedRows"][number];
type VisibleLocation = ReturnType<typeof useCombinedStockViewState>["visibleLocations"][number];

export function CombinedStockGroupRow({
  groupName,
  groupRows,
  colSpan,
  formatAmount,
}: {
  groupName: string;
  groupRows: CombinedRow[];
  colSpan: number;
  formatAmount: CombinedStockViewProps["formatAmount"];
}) {
  const groupTotal = groupRows.reduce((s, r) => s + r.totalQty, 0);
  const groupValue = sumFinancialInventoryRows(groupRows);
  return (
    <StockGroupHeading
      groupName={groupName}
      count={groupRows.length}
      colSpan={colSpan}
      quantity={formatNumber(groupTotal, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
    >
      {groupValue !== 0 && <span className="ms-3">{formatAmount(groupValue)}</span>}
    </StockGroupHeading>
  );
}

function CombinedStockLocationCell({
  row,
  loc,
  openMovement,
}: {
  row: CombinedRow;
  loc: VisibleLocation;
  openMovement: CombinedStockViewProps["openMovement"];
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const cellQty = row.qtyByLocationName[loc.name] || 0;
  return (
    <td
      className="px-4 py-2 text-end font-mono whitespace-nowrap cursor-pointer text-muted-foreground hover:text-foreground hover:underline"
      title={t("location-inventory.viewMovementAt", { name: loc.name })}
      {...activationProps(
        (e) => {
          e.stopPropagation();
          openMovement(loc.id, loc.name, row.stockItemId, row.stockItemName);
        },
        { role: null }
      )}
    >
      {cellQty !== 0 ? (
        <span className={cellQty < 0 ? "text-destructive-soft-foreground" : undefined}>
          {formatNumber(cellQty, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
        </span>
      ) : (
        <span className="text-muted-foreground/30">—</span>
      )}
    </td>
  );
}

export function CombinedStockItemRow({
  row,
  rowIndex,
  isSelected,
  showCategory,
  visibleLocations,
  openMovement,
  formatAmount,
}: {
  row: CombinedRow;
  rowIndex: number;
  isSelected: boolean;
  showCategory: boolean;
  visibleLocations: VisibleLocation[];
  openMovement: CombinedStockViewProps["openMovement"];
  formatAmount: CombinedStockViewProps["formatAmount"];
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const mhd = useContext(MhdSales);
  return (
    <tr
      className={cn(
        "transition-colors has-[td[data-mhd-selected=true]]:bg-success/10",
        isSelected ? "bg-accent text-accent-foreground" : "hover-elevate"
      )}
      data-testid={`row-allstock-${row.stockItemId}`}
      data-allstock-row-index={rowIndex}
    >
      <td
        className={cn(
          "px-4 py-2 font-medium whitespace-nowrap sticky start-0 z-10 transition-colors cursor-pointer",
          isSelected ? "bg-accent" : "bg-background"
        )}
        title={t("location-inventory.viewStockMovementAcross")}
        {...activationProps(() => openMovement(null, null, row.stockItemId, row.stockItemName), {
          role: null,
        })}
        data-testid={`button-allstock-name-${row.stockItemId}`}
      >
        <span className="hover:underline">
          <MhdName id={row.stockItemId} name={row.stockItemName} />
        </span>
      </td>
      {mhd ? (
        <MhdCombinedStockCells row={row} formatAmount={formatAmount} />
      ) : (
        <>
          {showCategory && <StockCategoryCell row={row} />}
          {visibleLocations.map((loc) => (
            <CombinedStockLocationCell key={loc.name} row={row} loc={loc} openMovement={openMovement} />
          ))}
          <td className="px-4 py-2 text-end font-mono font-semibold whitespace-nowrap border-s">
            {formatNumber(row.totalQty, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
          </td>
          <td className="px-4 py-2 text-end font-mono text-muted-foreground whitespace-nowrap">
            {row.avgCost > 0 ? formatAmount(row.avgCost) : <span className="text-muted-foreground/30">—</span>}
          </td>
          <td className="px-4 py-2 text-end font-mono whitespace-nowrap">
            {row.totalValue !== 0 ? (
              <span className={cn("font-medium", row.totalValue < 0 && "text-destructive-soft-foreground")}>
                {formatAmount(row.totalValue)}
              </span>
            ) : (
              <span className="text-muted-foreground/30">—</span>
            )}
          </td>
        </>
      )}
    </tr>
  );
}

function MhdCombinedStockCells({
  row,
  formatAmount,
}: {
  row: CombinedRow;
  formatAmount: CombinedStockViewProps["formatAmount"];
}) {
  return (
    <>
      <td className="px-4 py-2 text-end font-mono whitespace-nowrap">
        {row.avgCost > 0 ? formatAmount(row.avgCost) : "—"}
      </td>
      <td className="px-4 py-2 text-end font-mono font-semibold">
        {formatNumber(row.totalQty, { maximumFractionDigits: 2 })}
      </td>
      <DraftCell row={row} />
      <SoldCell id={row.stockItemId} />
    </>
  );
}

function StockCategoryCell({ row }: { row: CombinedStockRow }) {
  return (
    <td className="px-4 py-2 whitespace-nowrap" data-testid={`allstock-category-${row.stockItemId}`}>
      {row.categoryName ? (
        <Badge variant="secondary" className="text-xs font-normal">
          {row.categoryName}
        </Badge>
      ) : (
        <span className="text-muted-foreground/40 text-xs">—</span>
      )}
    </td>
  );
}
