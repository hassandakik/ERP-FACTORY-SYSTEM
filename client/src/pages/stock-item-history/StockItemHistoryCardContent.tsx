import { StockReportColumnControls, useStockReportColumnMenus, type StockReportColumn } from "../stock-ledger/stockReportColumnMenus";
// Extracted from ./StockItemHistory.tsx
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
import type { useStockItemHistoryState } from "./useStockItemHistoryState";
import type { StockItemSummary } from "./StockItemHistoryTypes";

const historyColumns: StockReportColumn<StockItemSummary["monthlyData"][number]>[] = [
  { id: "month", label: "Month", kind: "text", value: (m) => m.monthName },
  { id: "inQty", label: "Inward quantity", kind: "number", value: (m) => m.inwardQty },
  { id: "inValue", label: "Inward value", kind: "number", value: (m) => m.inwardValue },
  { id: "outQty", label: "Outward quantity", kind: "number", value: (m) => m.outwardQty },
  { id: "outValue", label: "Outward value", kind: "number", value: (m) => m.outwardValue },
  { id: "closingQty", label: "Closing quantity", kind: "number", value: (m) => m.closingQty },
  { id: "closingValue", label: "Closing value", kind: "number", value: (m) => m.closingValue },
];

// Phone month cards open through a real button in the title (a list item cannot take role="button").
export function StockItemHistoryCardContent({
  data,
  formatAmount,
  formatNumber,
  handleMonthClick,
  filterScope,
}: Pick<ReturnType<typeof useStockItemHistoryState>, "data" | "formatAmount" | "formatNumber" | "handleMonthClick" | "filterScope">) {
  const menus = useStockReportColumnMenus(data?.monthlyData ?? [], historyColumns, filterScope, "stock-month-history");
  return (
    <CardContent>
      <StockReportColumnControls menus={menus} />
      <div className="hidden md:block phone-land:hidden">
        <ErpListTable
          pageKey="stock-item-monthly-history"
          minimumWidth="52rem"
          scrollLabel="Stock item monthly summary"
        >
          <TableHeader className="sticky top-0 z-30 bg-background">
            <TableRow>
              <TableHead rowSpan={2} className="align-bottom border-e">
                {menus.render("month", "desktop")}
              </TableHead>
              <TableHead colSpan={2} className="border-e text-center">
                Inwards
              </TableHead>
              <TableHead colSpan={2} className="border-e text-center">
                Outwards
              </TableHead>
              <TableHead colSpan={2} className="text-center">
                Closing Balance
              </TableHead>
            </TableRow>
            <TableRow>
              <TableHead className="text-end">{menus.render("inQty", "desktop")}</TableHead>
              <TableHead className="border-e text-end">{menus.render("inValue", "desktop")}</TableHead>
              <TableHead className="text-end">{menus.render("outQty", "desktop")}</TableHead>
              <TableHead className="border-e text-end">{menus.render("outValue", "desktop")}</TableHead>
              <TableHead className="text-end">{menus.render("closingQty", "desktop")}</TableHead>
              <TableHead className="text-end">{menus.render("closingValue", "desktop")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {menus.filteredRows.map((month) => {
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
                    {month.inwardQty > 0 ? formatNumber(month.inwardQty, 0) : ""}
                  </TableCell>
                  <TableCell className="border-e text-end tabular-nums">
                    {month.inwardValue > 0 ? formatAmount(month.inwardValue) : ""}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {month.outwardQty > 0 ? formatNumber(month.outwardQty, 0) : ""}
                  </TableCell>
                  <TableCell className="border-e text-end tabular-nums">
                    {month.outwardValue > 0 ? formatAmount(month.outwardValue) : ""}
                  </TableCell>
                  <TableCell className="text-end font-medium tabular-nums">
                    {month.closingQty !== 0 ? formatNumber(month.closingQty, 0) : ""}
                  </TableCell>
                  <TableCell className="text-end font-medium tabular-nums">
                    {month.closingValue !== 0 ? formatAmount(month.closingValue) : ""}
                  </TableCell>
                </TableRow>
              );
            })}

            {menus.filteredRows.length === 0 && <TableRow><TableCell colSpan={7} className="py-6 text-center text-muted-foreground">No months match the column filters.</TableCell></TableRow>}
            <TableRow className="bg-muted/50 font-bold">
              <TableCell className="border-e">Grand Total</TableCell>
              <TableCell className="text-end tabular-nums">
                {formatNumber(data?.grandTotal.inwardQty || 0, 0)}
              </TableCell>
              <TableCell className="border-e text-end tabular-nums">
                {formatAmount(data?.grandTotal.inwardValue || 0)}
              </TableCell>
              <TableCell className="text-end tabular-nums">
                {formatNumber(data?.grandTotal.outwardQty || 0, 0)}
              </TableCell>
              <TableCell className="border-e text-end tabular-nums">
                {formatAmount(data?.grandTotal.outwardValue || 0)}
              </TableCell>
              <TableCell className="text-end tabular-nums">
                {formatNumber(data?.grandTotal.closingQty || 0, 0)}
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
          {menus.filteredRows.length === 0 && <p className="p-4 text-sm text-muted-foreground">No months match the column filters.</p>}
          {menus.filteredRows.map((month) => {
            const hasData = month.inwardQty > 0 || month.outwardQty > 0 || month.closingQty !== 0;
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
                    label="Inward quantity"
                    value={month.inwardQty > 0 ? formatNumber(month.inwardQty, 0) : "—"}
                  />
                  <ResponsiveDataListField
                    label="Inward value"
                    value={month.inwardValue > 0 ? formatAmount(month.inwardValue) : "—"}
                  />
                  <ResponsiveDataListField
                    label="Outward quantity"
                    value={month.outwardQty > 0 ? formatNumber(month.outwardQty, 0) : "—"}
                  />
                  <ResponsiveDataListField
                    label="Outward value"
                    value={month.outwardValue > 0 ? formatAmount(month.outwardValue) : "—"}
                  />
                  <ResponsiveDataListField
                    label="Closing quantity"
                    value={month.closingQty !== 0 ? formatNumber(month.closingQty, 0) : "—"}
                  />
                  <ResponsiveDataListField
                    label="Closing value"
                    value={month.closingValue !== 0 ? formatAmount(month.closingValue) : "—"}
                  />
                </ResponsiveDataListFields>
              </ResponsiveDataListItem>
            );
          })}
        </ResponsiveDataList>

        {data && (
          <CoreErpSummaryGrid>
            <CoreErpSummaryItem>
              <CoreErpSummaryLabel>Total inwards</CoreErpSummaryLabel>
              <CoreErpSummaryValue>{formatNumber(data.grandTotal.inwardQty, 0)}</CoreErpSummaryValue>
              <p className="mt-1 wrap-break-word text-xs text-muted-foreground">
                {formatAmount(data.grandTotal.inwardValue)}
              </p>
            </CoreErpSummaryItem>
            <CoreErpSummaryItem>
              <CoreErpSummaryLabel>Total outwards</CoreErpSummaryLabel>
              <CoreErpSummaryValue>{formatNumber(data.grandTotal.outwardQty, 0)}</CoreErpSummaryValue>
              <p className="mt-1 wrap-break-word text-xs text-muted-foreground">
                {formatAmount(data.grandTotal.outwardValue)}
              </p>
            </CoreErpSummaryItem>
            <CoreErpSummaryItem>
              <CoreErpSummaryLabel>Closing balance</CoreErpSummaryLabel>
              <CoreErpSummaryValue>{formatNumber(data.grandTotal.closingQty, 0)}</CoreErpSummaryValue>
              <p className="mt-1 wrap-break-word text-xs text-muted-foreground">
                {formatAmount(data.grandTotal.closingValue)}
              </p>
            </CoreErpSummaryItem>
          </CoreErpSummaryGrid>
        )}
      </div>
    </CardContent>
  );
}
