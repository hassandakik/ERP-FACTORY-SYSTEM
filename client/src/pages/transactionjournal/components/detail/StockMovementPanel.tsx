import { StockReportColumnControls, useStockReportColumnMenus, type StockReportColumn } from "@/pages/stock-ledger/stockReportColumnMenus";
/**
 * Stock-movement bodies of the All Daybook voucher detail dialog: stock
 * transfers, and Production / Consumption / Mixed adjustments.
 *
 * Split out of TransactionJournal.tsx unchanged, including the Mixed voucher's
 * signed grand total (production adds, consumption subtracts) and its extra
 * adjustment-type column.
 */
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { JournalViewEntry } from "../../types";
import type { DetailPanelFormatters } from "./panelTypes";

function movementColumns(adjustment = false, mixed = false): StockReportColumn<JournalViewEntry>[] {
  return [
    { id: "name", label: "Item Name", kind: "text", value: (r) => r.stockItemName },
    { id: "code", label: "Item Code", kind: "text", value: (r) => r.stockItemCode || null },
    ...(mixed ? [{ id: "type", label: "Type", kind: "text" as const, value: (r: JournalViewEntry) => r.adjustmentType }] : []),
    { id: "qty", label: "Qty", kind: "number", value: (r) => r.quantity },
    { id: "rate", label: "Rate", kind: "number", value: (r) => r.rate },
    { id: "amount", label: "Total Amount", kind: "number", value: (r) => adjustment ? Math.abs(parseFloat(r.totalAmount || "0")) : r.totalAmount },
  ];
}

export function StockTransferPanel({
  stockRows,
  fmt,
  fmtNum,
}: {
  stockRows: JournalViewEntry[];
} & DetailPanelFormatters) {
  const grandTotal = stockRows.reduce((s, r) => s + parseFloat(r.totalAmount || "0"), 0);
  const grandQty = stockRows.reduce((s, r) => s + parseFloat(r.quantity || "0"), 0);
  const menus = useStockReportColumnMenus(stockRows, movementColumns(), JSON.stringify(stockRows.map((r) => [r.voucherId, r.id])), "journal-transfer-lines");
  return (
    <div>
      <h3 className="font-semibold mb-3">Transfer Items</h3>
      <StockReportColumnControls menus={menus} allSurfaces note="The original voucher totals remain unchanged." />
      <div className="border rounded-md overflow-x-auto">
        <Table mobileLayout="cards">
          <TableHeader className="sticky top-0 z-30 bg-background">
            <TableRow>
              <TableHead>Item Name</TableHead>
              <TableHead className="text-end">Qty</TableHead>
              <TableHead className="text-end">Rate</TableHead>
              <TableHead className="text-end">Total Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {menus.filteredRows.length === 0 && <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">No matching transfer items.</TableCell></TableRow>}
            {menus.filteredRows.map((r) => (
              <TableRow key={r.id} data-testid={`row-transfer-item-${r.id}`}>
                <TableCell>
                  <div className="font-medium">{r.stockItemName}</div>
                  {r.stockItemCode && r.stockItemCode !== "-" && (
                    <div className="text-xs text-muted-foreground">{r.stockItemCode}</div>
                  )}
                </TableCell>
                <TableCell className="text-end font-mono">{fmtNum(r.quantity)}</TableCell>
                <TableCell className="text-end font-mono">{fmt(r.rate)}</TableCell>
                <TableCell className="text-end font-mono">{fmt(r.totalAmount)}</TableCell>
              </TableRow>
            ))}
            <TableRow className="font-bold bg-muted/50">
              <TableCell>Total</TableCell>
              <TableCell className="text-end font-mono">{fmtNum(grandQty)}</TableCell>
              <TableCell />
              <TableCell className="text-end font-mono">{fmt(grandTotal)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export function StockAdjustmentPanel({
  vtype,
  stockRows,
  fmt,
  fmtNum,
}: { vtype: string; stockRows: JournalViewEntry[] } & DetailPanelFormatters) {
  const isMixed = vtype === "Mixed";
  const grandTotal = isMixed
    ? stockRows.reduce((s, r) => {
        const amt = Math.abs(parseFloat(r.totalAmount || "0"));
        return r.adjustmentType === "Production" ? s + amt : s - amt;
      }, 0)
    : stockRows.reduce((s, r) => s + Math.abs(parseFloat(r.totalAmount || "0")), 0);
  const grandQty = stockRows.reduce((s, r) => s + Math.abs(parseFloat(r.quantity || "0")), 0);
  const menus = useStockReportColumnMenus(stockRows, movementColumns(true, isMixed), JSON.stringify([vtype, stockRows.map((r) => [r.voucherId, r.id])]), "journal-adjustment-lines");
  return (
    <div>
      <h3 className="font-semibold mb-3">Stock Items</h3>
      <StockReportColumnControls menus={menus} allSurfaces note="The original voucher totals remain unchanged." />
      <div className="border rounded-md overflow-x-auto">
        <Table mobileLayout="cards">
          <TableHeader className="sticky top-0 z-30 bg-background">
            <TableRow>
              <TableHead>Item Name</TableHead>
              {isMixed && <TableHead>Type</TableHead>}
              <TableHead className="text-end">Qty</TableHead>
              <TableHead className="text-end">Rate</TableHead>
              <TableHead className="text-end">Total Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {menus.filteredRows.length === 0 && <TableRow><TableCell colSpan={isMixed ? 5 : 4} className="py-6 text-center text-muted-foreground">No matching stock items.</TableCell></TableRow>}
            {menus.filteredRows.map((r) => (
              <TableRow key={r.id} data-testid={`row-adj-item-${r.id}`}>
                <TableCell>
                  <div className="font-medium">{r.stockItemName}</div>
                  {r.stockItemCode && r.stockItemCode !== "-" && (
                    <div className="text-xs text-muted-foreground">{r.stockItemCode}</div>
                  )}
                </TableCell>
                {isMixed && (
                  <TableCell>
                    <Badge variant={r.adjustmentType === "Production" ? "default" : "secondary"} className="text-xs">
                      {r.adjustmentType}
                    </Badge>
                  </TableCell>
                )}
                <TableCell className="text-end font-mono">{fmtNum(r.quantity)}</TableCell>
                <TableCell className="text-end font-mono">{fmt(r.rate)}</TableCell>
                <TableCell className="text-end font-mono">{fmt(Math.abs(parseFloat(r.totalAmount || "0")))}</TableCell>
              </TableRow>
            ))}
            <TableRow className="font-bold bg-muted/50">
              <TableCell colSpan={isMixed ? 2 : 1}>Total</TableCell>
              <TableCell className="text-end font-mono">{fmtNum(grandQty)}</TableCell>
              <TableCell />
              <TableCell className="text-end font-mono">{fmt(grandTotal)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
