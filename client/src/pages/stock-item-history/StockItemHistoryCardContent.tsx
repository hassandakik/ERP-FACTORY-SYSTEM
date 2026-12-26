// Extracted from ./StockItemHistory.tsx
import { formatFixed } from "@/lib/format";
import { CardContent } from "@/components/ui/card";
import {
  CoreErpSummaryGrid,
  CoreErpSummaryItem,
  CoreErpSummaryLabel,
  CoreErpSummaryValue,
} from "@/components/ui/core-erp-mobile";
import { ErpListTable } from "@/erp-core";
import {
  ResponsiveDataList,
  ResponsiveDataListField,
  ResponsiveDataListFields,
  ResponsiveDataListHeader,
  ResponsiveDataListItem,
  ResponsiveDataListTitle,
} from "@/components/ui/responsive-data-list";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useStockItemHistoryState } from "./useStockItemHistoryState";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { stockItemMonthColumns } from "./stockItemHistoryColumnHeaders";
import { FilteredNote, MobileFilters, NoMatches } from "@/pages/stock-ledger/columnFilterParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog, stockItemsText } from "@/i18n/catalog/stock-items";
import { type Currency } from "@/contexts/CurrencyContextValueProvider";
import { type StockItemSummary } from "@/pages/stock-item-history/StockItemHistoryTypes";

// Phone month cards open through a real button in the title (a list item cannot take role="button").
export function StockItemHistoryCardContent({
  data,
  formatAmount,
  handleMonthClick,
  filterScope,
}: Pick<ReturnType<typeof useStockItemHistoryState>, "data" | "formatAmount" | "handleMonthClick"> & {
  /** Company, item, year and period; a change starts with no header rules. */
  filterScope: string;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const allMonths = data?.monthlyData ?? [];
  const months = useLoadedTableColumnMenus(allMonths, stockItemMonthColumns, filterScope, "stock-history-months");
  const heading = (field: (typeof stockItemMonthColumns.fields)[number], label: string) => (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      {label}
      {months.render(field, "desktop", true)}
    </span>
  );
  const shownMonths = months.filteredRows;
  return (
    <CardContent>
      <MobileFilters testId="stock-history-months-mobile-filters" className="md:hidden phone-land:flex">
        {stockItemMonthColumns.fields.map((field) => (
          <span key={field}>{months.render(field, "mobile")}</span>
        ))}
      </MobileFilters>
      {months.active && (
        <FilteredNote
          shown={shownMonths.length}
          total={allMonths.length}
          clear={months.clear}
          testId="stock-history-months-filtered"
        />
      )}
      <div className="hidden md:block phone-land:hidden">
        <ErpListTable
          pageKey="stock-item-monthly-history"
          minimumWidth="52rem"
          scrollLabel={t("stock-items.stockItemMonthlySummary2")}
        >
          <TableHeader className="sticky top-0 z-30 bg-background">
            <TableRow>
              <TableHead rowSpan={2} className="align-bottom border-e">
                {heading("month", t("stock-items.month"))}
              </TableHead>
              <TableHead colSpan={2} className="border-e text-center">
                {t("stock-items.inwards")}
              </TableHead>
              <TableHead colSpan={2} className="border-e text-center">
                {t("stock-items.outwards")}
              </TableHead>
              <TableHead colSpan={2} className="text-center">
                {t("stock-items.closingBalance")}
              </TableHead>
            </TableRow>
            <TableRow>
              <TableHead className="text-end">{heading("inwardQty", t("stock-items.qty2"))}</TableHead>
              <TableHead className="border-e text-end">{heading("inwardValue", t("stock-items.value"))}</TableHead>
              <TableHead className="text-end">{heading("outwardQty", t("stock-items.qty2"))}</TableHead>
              <TableHead className="border-e text-end">{heading("outwardValue", t("stock-items.value"))}</TableHead>
              <TableHead className="text-end">{heading("closingQty", t("stock-items.qty2"))}</TableHead>
              <TableHead className="text-end">{heading("closingValue", t("stock-items.value"))}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {months.active && shownMonths.length === 0 && <NoMatches colSpan={7} />}
            {shownMonths.map((month) => {
              const hasData = month.inwardQty > 0 || month.outwardQty > 0 || month.closingQty !== 0;
              return (
                <TableRow
                  key={month.month}
                  className={hasData ? "cursor-pointer hover:bg-muted/50" : ""}
                  onClick={() => hasData && handleMonthClick(month.month)}
                  data-testid={`row-month-${month.month}`}
                >
                  <TableCell className="border-e font-medium">{month.monthName}</TableCell>
                  <TableCell className="text-end tabular-nums">
                    {month.inwardQty > 0 ? formatFixed(month.inwardQty, 0) : ""}
                  </TableCell>
                  <TableCell className="border-e text-end tabular-nums">
                    {month.inwardValue > 0 ? formatAmount(month.inwardValue) : ""}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {month.outwardQty > 0 ? formatFixed(month.outwardQty, 0) : ""}
                  </TableCell>
                  <TableCell className="border-e text-end tabular-nums">
                    {month.outwardValue > 0 ? formatAmount(month.outwardValue) : ""}
                  </TableCell>
                  <TableCell className="text-end font-medium tabular-nums">
                    {month.closingQty !== 0 ? formatFixed(month.closingQty, 0) : ""}
                  </TableCell>
                  <TableCell className="text-end font-medium tabular-nums">
                    {month.closingValue !== 0 ? formatAmount(month.closingValue) : ""}
                  </TableCell>
                </TableRow>
              );
            })}

            <TableRow className="bg-muted/50 font-bold">
              <TableCell className="border-e">{t("stock-items.grandTotal")}</TableCell>
              <TableCell className="text-end tabular-nums">{formatFixed(data?.grandTotal.inwardQty || 0, 0)}</TableCell>
              <TableCell className="border-e text-end tabular-nums">
                {formatAmount(data?.grandTotal.inwardValue || 0)}
              </TableCell>
              <TableCell className="text-end tabular-nums">
                {formatFixed(data?.grandTotal.outwardQty || 0, 0)}
              </TableCell>
              <TableCell className="border-e text-end tabular-nums">
                {formatAmount(data?.grandTotal.outwardValue || 0)}
              </TableCell>
              <TableCell className="text-end tabular-nums">
                {formatFixed(data?.grandTotal.closingQty || 0, 0)}
              </TableCell>
              <TableCell className="text-end tabular-nums">
                {formatAmount(data?.grandTotal.closingValue || 0)}
              </TableCell>
            </TableRow>
          </TableBody>
        </ErpListTable>
      </div>

      <div className="space-y-3 md:hidden phone-land:block">
        <ResponsiveDataList>
          {months.active && shownMonths.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("stock-items.noRowsMatchThe")}</p>
          )}
          {shownMonths.map((month) => {
            const hasData = month.inwardQty > 0 || month.outwardQty > 0 || month.closingQty !== 0;
            return renderResponsiveDataListItem(month, hasData, handleMonthClick, formatAmount);
          })}
        </ResponsiveDataList>

        {data && <TotalInwardsSection data={data} formatAmount={formatAmount} />}
      </div>
    </CardContent>
  );
}

function TotalInwardsSection({
  data,
  formatAmount,
}: {
  data: StockItemSummary;
  formatAmount: (amount: number | string | null | undefined, currency?: Currency) => string;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <CoreErpSummaryGrid>
      <CoreErpSummaryItem>
        <CoreErpSummaryLabel>{t("stock-items.totalInwards")}</CoreErpSummaryLabel>
        <CoreErpSummaryValue>{formatFixed(data.grandTotal.inwardQty, 0)}</CoreErpSummaryValue>
        <p className="mt-1 wrap-break-word text-xs text-muted-foreground">
          {formatAmount(data.grandTotal.inwardValue)}
        </p>
      </CoreErpSummaryItem>
      <CoreErpSummaryItem>
        <CoreErpSummaryLabel>{t("stock-items.totalOutwards")}</CoreErpSummaryLabel>
        <CoreErpSummaryValue>{formatFixed(data.grandTotal.outwardQty, 0)}</CoreErpSummaryValue>
        <p className="mt-1 wrap-break-word text-xs text-muted-foreground">
          {formatAmount(data.grandTotal.outwardValue)}
        </p>
      </CoreErpSummaryItem>
      <CoreErpSummaryItem>
        <CoreErpSummaryLabel>{t("stock-items.closingBalance2")}</CoreErpSummaryLabel>
        <CoreErpSummaryValue>{formatFixed(data.grandTotal.closingQty, 0)}</CoreErpSummaryValue>
        <p className="mt-1 wrap-break-word text-xs text-muted-foreground">
          {formatAmount(data.grandTotal.closingValue)}
        </p>
      </CoreErpSummaryItem>
    </CoreErpSummaryGrid>
  );
}

function renderResponsiveDataListItem(
  month: NonNullable<NonNullable<ReturnType<typeof useStockItemHistoryState>["data"]>["monthlyData"]>[number],
  hasData: boolean,
  handleMonthClick: (month: number) => void,
  formatAmount: (
    amount: number | string | null | undefined,
    currency?: import("../../contexts/CurrencyContextValueProvider").Currency
  ) => string
) {
  return (
    <ResponsiveDataListItem
      key={month.month}
      className={hasData ? "cursor-pointer" : "opacity-50"}
      onClick={() => hasData && handleMonthClick(month.month)}
      data-testid={`row-month-${month.month}`}
    >
      <ResponsiveDataListHeader>
        <ResponsiveDataListTitle>
          {hasData ? (
            <button type="button" className="text-start hover:underline">
              {month.monthName}
            </button>
          ) : (
            month.monthName
          )}
        </ResponsiveDataListTitle>
      </ResponsiveDataListHeader>
      <ResponsiveDataListFields>
        <ResponsiveDataListField
          label={stockItemsText("stock-items.inwardQuantity")}
          value={month.inwardQty > 0 ? formatFixed(month.inwardQty, 0) : "—"}
        />
        <ResponsiveDataListField
          label={stockItemsText("stock-items.inwardValue")}
          value={month.inwardValue > 0 ? formatAmount(month.inwardValue) : "—"}
        />
        <ResponsiveDataListField
          label={stockItemsText("stock-items.outwardQuantity")}
          value={month.outwardQty > 0 ? formatFixed(month.outwardQty, 0) : "—"}
        />
        <ResponsiveDataListField
          label={stockItemsText("stock-items.outwardValue")}
          value={month.outwardValue > 0 ? formatAmount(month.outwardValue) : "—"}
        />
        <ResponsiveDataListField
          label={stockItemsText("stock-items.closingQuantity2")}
          value={month.closingQty !== 0 ? formatFixed(month.closingQty, 0) : "—"}
        />
        <ResponsiveDataListField
          label={stockItemsText("stock-items.closingValue2")}
          value={month.closingValue !== 0 ? formatAmount(month.closingValue) : "—"}
        />
      </ResponsiveDataListFields>
    </ResponsiveDataListItem>
  );
}
