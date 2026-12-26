// Extracted from ./StockItemVouchers.tsx
import { TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useStockItemVouchersState } from "./useStockItemVouchersState";
import { stockItemVoucherColumns } from "@/pages/stock-item-history/stockItemHistoryColumnHeaders";
import { StockItemsMessage, stockItemsText } from "@/i18n/catalog/stock-items";

export function renderTableRow(
  formatNumber: ReturnType<typeof useStockItemVouchersState>["formatNumber"],
  data: NonNullable<ReturnType<typeof useStockItemVouchersState>["data"]>,
  formatAmount: ReturnType<typeof useStockItemVouchersState>["formatAmount"]
) {
  return (
    <TableRow className="bg-muted/50 font-bold">
      <TableCell colSpan={3} className="border-e">
        <StockItemsMessage k="stock-items.totals" />
      </TableCell>
      <TableCell className="text-end tabular-nums">{formatNumber(data.totals.inwardQty, 0)}</TableCell>
      <TableCell className="text-end tabular-nums">{formatAmount(data.totals.inwardRate)}</TableCell>
      <TableCell className="text-end tabular-nums border-e">{formatAmount(data.totals.inwardValue)}</TableCell>
      <TableCell className="text-end tabular-nums">{formatNumber(data.totals.outwardQty, 0)}</TableCell>
      <TableCell className="text-end tabular-nums">{formatAmount(data.totals.outwardRate)}</TableCell>
      <TableCell className="text-end tabular-nums border-e">{formatAmount(data.totals.outwardValue)}</TableCell>
      <TableCell className="text-end tabular-nums">{formatNumber(data.totals.closingQty, 0)}</TableCell>
      <TableCell className="text-end tabular-nums">{formatAmount(data.totals.closingRate)}</TableCell>
      <TableCell className="text-end tabular-nums">{formatAmount(data.totals.closingValue)}</TableCell>
    </TableRow>
  );
}

export function renderTableHeader(
  desktopHeader: (label: string, field: (typeof stockItemVoucherColumns.fields)[number]) => React.JSX.Element
) {
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead rowSpan={2} className="align-bottom border-e w-[80px]">
          {desktopHeader(stockItemsText("stock-items.date"), "date")}
        </TableHead>
        <TableHead rowSpan={2} className="align-bottom border-e">
          {desktopHeader(stockItemsText("stock-items.particulars"), "particulars")}
        </TableHead>
        <TableHead rowSpan={2} className="align-bottom border-e">
          {desktopHeader(stockItemsText("stock-items.vchType"), "vchType")}
        </TableHead>
        <TableHead colSpan={3} className="text-center border-e">
          <StockItemsMessage k="stock-items.inwards" />
        </TableHead>
        <TableHead colSpan={3} className="text-center border-e">
          <StockItemsMessage k="stock-items.outwards" />
        </TableHead>
        <TableHead colSpan={3} className="text-center">
          <StockItemsMessage k="stock-items.closing" />
        </TableHead>
      </TableRow>
      <TableRow>
        <TableHead className="text-end w-[60px]">
          {desktopHeader(stockItemsText("stock-items.qty2"), "inwardQty")}
        </TableHead>
        <TableHead className="text-end w-[60px]">
          {desktopHeader(stockItemsText("stock-items.rate"), "inwardRate")}
        </TableHead>
        <TableHead className="text-end border-e w-[80px]">
          {desktopHeader(stockItemsText("stock-items.value"), "inwardValue")}
        </TableHead>
        <TableHead className="text-end w-[60px]">
          {desktopHeader(stockItemsText("stock-items.qty2"), "outwardQty")}
        </TableHead>
        <TableHead className="text-end w-[60px]">
          {desktopHeader(stockItemsText("stock-items.rate"), "outwardRate")}
        </TableHead>
        <TableHead className="text-end border-e w-[80px]">
          {desktopHeader(stockItemsText("stock-items.value"), "outwardValue")}
        </TableHead>
        <TableHead className="text-end w-[60px]">
          {desktopHeader(stockItemsText("stock-items.qty2"), "closingQty")}
        </TableHead>
        <TableHead className="text-end w-[60px]">
          {desktopHeader(stockItemsText("stock-items.rate"), "closingRate")}
        </TableHead>
        <TableHead className="text-end w-[80px]">
          {desktopHeader(stockItemsText("stock-items.value"), "closingValue")}
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}
