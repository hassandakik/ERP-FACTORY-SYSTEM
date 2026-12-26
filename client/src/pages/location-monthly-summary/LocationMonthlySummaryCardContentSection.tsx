// Extracted from ./LocationMonthlySummary.tsx to keep that module under the source-size cap.
import { CardContent } from "@/components/ui/card";
import type { useLocationMonthlySummaryState } from "./useLocationMonthlySummaryState";
import { SummaryGrandTotal, SummaryMonthRow, SummaryTableHead } from "./LocationMonthlySummaryRows";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { monthlySummaryCatalog } from "@/i18n/catalog/monthly-summary";
import { type AuthMe } from "@shared/apiTypes";

export function LocationMonthlySummaryCardContentSection({
  data,
  fmtQty,
  fmtRate,
  fmtVal,
  handleMonthClick,
  isAllLocationsMode,
  mobileCards,
  periodFilter,
  posUser,
  selectedRowIndex,
  setDetailDirection,
  setDetailMonth,
  setDetailMonthName,
  setDetailOpen,
  setDetailYear,
  tableScrollContainer,
  visibleRows,
}: Pick<
  ReturnType<typeof useLocationMonthlySummaryState>,
  | "data"
  | "fmtQty"
  | "fmtRate"
  | "fmtVal"
  | "handleMonthClick"
  | "isAllLocationsMode"
  | "mobileCards"
  | "periodFilter"
  | "posUser"
  | "selectedRowIndex"
  | "setDetailDirection"
  | "setDetailMonth"
  | "setDetailMonthName"
  | "setDetailOpen"
  | "setDetailYear"
  | "tableScrollContainer"
  | "visibleRows"
>) {
  const fmt = { fmtQty, fmtRate, fmtVal };
  const rowState = {
    ...fmt,
    selectedRowIndex,
    isAllLocationsMode,
    handleMonthClick,
    posUser,
    periodFilter,
    setDetailDirection,
    setDetailMonth,
    setDetailMonthName,
    setDetailOpen,
    setDetailYear,
  };
  return (
    <CardContent className="overflow-auto flex-1 p-0" ref={tableScrollContainer}>
      <MobileCardsTable
        {...mobileCards.tableProps}
        className="w-full text-sm border-collapse"
        style={{ minWidth: "900px" }}
      >
        <SummaryTableHead posUser={posUser} />
        <tbody>
          {visibleRows.length === 0 && <NoStockMovement posUser={posUser} />}
          {visibleRows.map((month, idx) => (
            <SummaryMonthRow key={month.month} month={month} idx={idx} state={rowState} />
          ))}
        </tbody>

        {/* Grand Total */}
        {data?.grandTotal && <SummaryGrandTotal grandTotal={data.grandTotal} posUser={posUser} fmt={fmt} />}
      </MobileCardsTable>
    </CardContent>
  );
}

function NoStockMovement({ posUser }: { posUser: AuthMe | undefined }) {
  const { t } = useModuleTranslation(monthlySummaryCatalog);
  return (
    <tr>
      <td colSpan={posUser ? 5 : 13} className="text-center py-12 text-muted-foreground">
        {t("monthly-summary.noStockMovementFor")}
      </td>
    </tr>
  );
}
