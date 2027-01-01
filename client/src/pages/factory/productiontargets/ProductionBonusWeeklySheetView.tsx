// Extracted from ./ProductionBonusWeeklySheet.tsx to keep that module under the source-size cap.
import { useProductionBonusWeeklySheetState, type Props } from "./ProductionBonusWeeklySheetLinkedDailyProgress";
import {
  ProductionBonusWeeklySheetProductionBonusMobileWorkers,
  ProductionBonusWeeklySheetHeader,
} from "./ProductionBonusWeeklySheetProductionBonusMobileWorkers";
import { ProductionBonusWeeklySheetTable } from "./ProductionBonusWeeklySheetTable";

export function ProductionBonusWeeklySheet(props: Props) {
  const {
    arrangedWorkers,
    dates,
    dayTotals,
    displayedTotal,
    dt,
    includesWeekly,
    loading,
    manualAmounts,
    manualMode,
    manuallyPaidIds,
    onAmountChange,
    onToggle,
    rangeLabel,
    renderDayActions,
    selected,
    t,
    totalExtra,
    totalProduced,
    totalTarget,
    totalWorkdays,
    visibleWorkers,
  } = useProductionBonusWeeklySheetState(props);

  return (
    <section
      className="min-w-0 overflow-hidden rounded-xl border border-border/70 bg-card shadow-sm"
      aria-label={t("sheetView")}
      data-testid="production-bonus-daily-sheet"
    >
      <ProductionBonusWeeklySheetHeader rangeLabel={rangeLabel} t={t} totalWorkdays={totalWorkdays} />
      <ProductionBonusWeeklySheetProductionBonusMobileWorkers
        arrangedWorkers={arrangedWorkers}
        dates={dates}
        displayedTotal={displayedTotal}
        dt={dt}
        includesWeekly={includesWeekly}
        loading={loading}
        manualAmounts={manualAmounts}
        manualMode={manualMode}
        manuallyPaidIds={manuallyPaidIds}
        onAmountChange={onAmountChange}
        onToggle={onToggle}
        renderDayActions={renderDayActions}
        selected={selected}
        t={t}
        totalExtra={totalExtra}
        totalProduced={totalProduced}
        totalTarget={totalTarget}
        visibleWorkers={visibleWorkers}
      />
      <div
        className="hidden w-full min-w-0 md:block phone-land:hidden"
        data-testid="production-daily-sheet-scroll-area"
      >
        <ProductionBonusWeeklySheetTable
          {...{ arrangedWorkers, dates, dayTotals, displayedTotal, includesWeekly, loading, manualAmounts, manualMode }}
          {...{ manuallyPaidIds, onAmountChange, onToggle, renderDayActions, selected, t, visibleWorkers }}
          {...{ totalExtra, totalProduced, totalTarget }}
        />
      </div>
    </section>
  );
}
