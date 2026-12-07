// Extracted from ./LocationMonthlySummaryCardContentSection.tsx: header, month rows and grand total of the summary table.
import { hasActivity, type useLocationMonthlySummaryState } from "./useLocationMonthlySummaryState";
import { activationProps } from "@/lib/keyboardActivation";

type SummaryState = ReturnType<typeof useLocationMonthlySummaryState>;
type MonthRow = SummaryState["visibleRows"][number];
type Formatters = Pick<SummaryState, "fmtQty" | "fmtRate" | "fmtVal">;
type DetailSetters = Pick<
  SummaryState,
  "periodFilter" | "setDetailDirection" | "setDetailMonth" | "setDetailMonthName" | "setDetailOpen" | "setDetailYear"
>;

/** Rate and Value cells of one column group (hidden for POS users), sharing the group's classes. */
function RateValueCells({
  posUser,
  className,
  rate,
  value,
  fmt,
}: {
  posUser: SummaryState["posUser"];
  className: string;
  rate: Parameters<SummaryState["fmtRate"]>[0];
  value: Parameters<SummaryState["fmtVal"]>[0];
  fmt: Formatters;
}) {
  if (posUser) return null;
  return (
    <>
      <td className={className}>{fmt.fmtRate(rate)}</td>
      <td className={className}>{fmt.fmtVal(value)}</td>
    </>
  );
}

export function SummaryTableHead({ posUser }: { posUser: SummaryState["posUser"] }) {
  return (
    <thead className="sticky top-0 z-30">
      <tr className="bg-muted border-b">
        <th rowSpan={2} className="text-left align-bottom px-3 py-2 border-r font-semibold w-28">
          Month
        </th>
        <th colSpan={posUser ? 1 : 3} className="text-center px-2 py-1.5 border-r font-semibold text-muted-foreground">
          Opening
        </th>
        <th
          colSpan={posUser ? 1 : 3}
          className="text-center px-2 py-1.5 border-r font-semibold text-green-700 dark:text-green-400"
        >
          Stock In
        </th>
        <th
          colSpan={posUser ? 1 : 3}
          className="text-center px-2 py-1.5 border-r font-semibold text-red-700 dark:text-red-400"
        >
          Stock Out
        </th>
        <th colSpan={posUser ? 1 : 3} className="text-center px-2 py-1.5 font-semibold text-primary">
          Closing
        </th>
      </tr>
      <tr className="bg-muted/70 border-b text-xs">
        <th className="text-right px-3 py-1.5 font-medium text-muted-foreground border-r">Qty</th>
        {!posUser && (
          <>
            <th className="text-right px-3 py-1.5 font-medium text-muted-foreground border-r">Rate</th>
            <th className="text-right px-3 py-1.5 font-medium text-muted-foreground border-r">Value</th>
          </>
        )}
        <th className="text-right px-3 py-1.5 font-medium border-r text-green-700 dark:text-green-400">Qty</th>
        {!posUser && (
          <>
            <th className="text-right px-3 py-1.5 font-medium border-r text-green-700 dark:text-green-400">Rate</th>
            <th className="text-right px-3 py-1.5 font-medium border-r text-green-700 dark:text-green-400">Value</th>
          </>
        )}
        <th className="text-right px-3 py-1.5 font-medium border-r text-red-700 dark:text-red-400">Sold Qty</th>
        {!posUser && (
          <>
            <th className="text-right px-3 py-1.5 font-medium border-r text-red-700 dark:text-red-400">
              Selling Price
            </th>
            <th className="text-right px-3 py-1.5 font-medium border-r text-red-700 dark:text-red-400">Sales Value</th>
          </>
        )}
        <th className="text-right px-3 py-1.5 font-medium text-primary">Qty</th>
        {!posUser && (
          <>
            <th className="text-right px-3 py-1.5 font-medium text-primary">Rate</th>
            <th className="text-right px-3 py-1.5 font-medium text-primary">Value</th>
          </>
        )}
      </tr>
    </thead>
  );
}

/** Stock In / Stock Out quantity; a positive one opens that month's movement detail. */
function MovementQty({
  month,
  qty,
  direction,
  isAllLocationsMode,
  fmtQty,
  detail,
}: {
  month: MonthRow;
  qty: MonthRow["inwardQty"];
  direction: "in" | "out";
  isAllLocationsMode: boolean;
  fmtQty: SummaryState["fmtQty"];
  detail: DetailSetters;
}) {
  if (!(!isAllLocationsMode && qty > 0)) return <>{fmtQty(qty)}</>;
  return (
    <button
      className="underline decoration-dotted underline-offset-2 cursor-pointer hover:opacity-70 transition-opacity"
      onClick={(e) => {
        e.stopPropagation();
        const y = new Date(detail.periodFilter.fromDate).getFullYear();
        detail.setDetailYear(y);
        detail.setDetailMonth(month.month);
        detail.setDetailMonthName(month.monthName);
        detail.setDetailDirection(direction);
        detail.setDetailOpen(true);
      }}
    >
      {fmtQty(qty)}
    </button>
  );
}

function monthRowClass(isSelected: boolean, isActive: boolean, isClickable: boolean): string {
  return `border-b transition-colors ${isClickable ? "cursor-pointer" : ""} ${isSelected ? "bg-primary/10 ring-1 ring-inset ring-primary" : isActive && isClickable ? "hover:bg-muted/40" : "text-muted-foreground/60"}`;
}

export function SummaryMonthRow({
  month,
  idx,
  state,
}: {
  month: MonthRow;
  idx: number;
  state: Pick<SummaryState, "selectedRowIndex" | "isAllLocationsMode" | "handleMonthClick" | "posUser"> &
    Formatters &
    DetailSetters;
}) {
  const { posUser, fmtQty, isAllLocationsMode } = state;
  const isSelected = state.selectedRowIndex === idx;
  const isClickable = !isAllLocationsMode;
  const isActive = hasActivity(month);
  const movement = { month, isAllLocationsMode, fmtQty, detail: state };

  return (
    <tr
      className={monthRowClass(isSelected, isActive, isClickable)}
      {...activationProps(() => isClickable && isActive && state.handleMonthClick(month.month), { role: null })}
      data-testid={`row-month-${month.month}`}
      data-row-index={idx}
    >
      <td className="font-medium px-3 py-2.5 border-r">{month.monthName}</td>

      {/* Opening */}
      <td className="text-right px-3 py-2.5 tabular-nums border-r text-muted-foreground">{fmtQty(month.openingQty)}</td>
      <RateValueCells
        posUser={posUser}
        className="text-right px-3 py-2.5 tabular-nums border-r text-muted-foreground"
        rate={month.openingRate}
        value={month.openingValue}
        fmt={state}
      />

      {/* Stock In */}
      <td className="text-right px-3 py-2.5 tabular-nums border-r text-green-700 dark:text-green-400 font-medium">
        <MovementQty {...movement} qty={month.inwardQty} direction="in" />
      </td>
      <RateValueCells
        posUser={posUser}
        className="text-right px-3 py-2.5 tabular-nums border-r text-green-700 dark:text-green-400"
        rate={month.inwardRate}
        value={month.inwardValue}
        fmt={state}
      />

      {/* Stock Out */}
      <td className="text-right px-3 py-2.5 tabular-nums border-r text-red-700 dark:text-red-400 font-medium">
        <MovementQty {...movement} qty={month.outwardQty} direction="out" />
      </td>
      <RateValueCells
        posUser={posUser}
        className="text-right px-3 py-2.5 tabular-nums border-r text-red-700 dark:text-red-400"
        rate={month.outwardRate}
        value={month.outwardValue}
        fmt={state}
      />

      {/* Closing */}
      <td className="text-right px-3 py-2.5 tabular-nums font-semibold text-foreground">{fmtQty(month.closingQty)}</td>
      <RateValueCells
        posUser={posUser}
        className="text-right px-3 py-2.5 tabular-nums font-medium"
        rate={month.closingRate}
        value={month.closingValue}
        fmt={state}
      />
    </tr>
  );
}

/* Grand Total */
export function SummaryGrandTotal({
  grandTotal,
  posUser,
  fmt,
}: {
  grandTotal: NonNullable<NonNullable<SummaryState["data"]>["grandTotal"]>;
  posUser: SummaryState["posUser"];
  fmt: Formatters;
}) {
  return (
    <tfoot className="sticky bottom-0 z-10">
      <tr className="bg-muted font-bold border-t-2">
        <td className="px-3 py-2.5 border-r">Total</td>

        {/* Opening total */}
        <td className="text-right px-3 py-2.5 tabular-nums border-r text-muted-foreground">
          {fmt.fmtQty(grandTotal.openingQty)}
        </td>
        <RateValueCells
          posUser={posUser}
          className="text-right px-3 py-2.5 tabular-nums border-r text-muted-foreground"
          rate={grandTotal.openingRate}
          value={grandTotal.openingValue}
          fmt={fmt}
        />

        {/* In total */}
        <td className="text-right px-3 py-2.5 tabular-nums border-r text-green-700 dark:text-green-400">
          {fmt.fmtQty(grandTotal.inwardQty)}
        </td>
        <RateValueCells
          posUser={posUser}
          className="text-right px-3 py-2.5 tabular-nums border-r text-green-700 dark:text-green-400"
          rate={grandTotal.inwardRate}
          value={grandTotal.inwardValue}
          fmt={fmt}
        />

        {/* Out total */}
        <td className="text-right px-3 py-2.5 tabular-nums border-r text-red-700 dark:text-red-400">
          {fmt.fmtQty(grandTotal.outwardQty)}
        </td>
        <RateValueCells
          posUser={posUser}
          className="text-right px-3 py-2.5 tabular-nums border-r text-red-700 dark:text-red-400"
          rate={grandTotal.outwardRate}
          value={grandTotal.outwardValue}
          fmt={fmt}
        />

        {/* Closing total */}
        <td className="text-right px-3 py-2.5 tabular-nums text-foreground">{fmt.fmtQty(grandTotal.closingQty)}</td>
        <RateValueCells
          posUser={posUser}
          className="text-right px-3 py-2.5 tabular-nums"
          rate={grandTotal.closingRate}
          value={grandTotal.closingValue}
          fmt={fmt}
        />
      </tr>
    </tfoot>
  );
}
