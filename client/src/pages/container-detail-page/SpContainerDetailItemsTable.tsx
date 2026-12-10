import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
// Extracted from ./SpContainerDetailView.tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmt2, fmt4 } from "./useSpContainerDetailViewState";
import type { SpContainerDetail } from "@/pages/containers/types";
import { formatNumber } from "@/lib/format/numbers";

export function SpContainerDetailItemsTable({
  spc,
  baseCostAfterDiscount,
  discountFactor,
}: {
  spc: SpContainerDetail;
  baseCostAfterDiscount: number;
  discountFactor: number;
}) {
  const menus = useStockReportColumnMenus(spc.lines ?? [], [
    { id: "item", label: "Item Name", kind: "text", value: (line) => line.description || line.articleCode },
    { id: "qty", label: "Qty", kind: "number", value: (line) => parseFloat(line.qty ?? "0") },
    { id: "rate", label: "Rate", kind: "number", value: (line) => parseFloat(line.unitRateUsd ?? "0") * discountFactor },
    { id: "total", label: "Total", kind: "number", value: (line) => parseFloat(line.qty ?? "0") * (parseFloat(line.unitRateUsd ?? "0") * discountFactor) },
  ], JSON.stringify([spc.id, discountFactor]), "sp-container-lines");
  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      <div className="flex justify-between bg-muted/40 px-4 py-3 text-sm font-semibold">
        <span>
          {spc.invoiceNumber} <span className="text-muted-foreground font-normal ms-2">USD</span>
        </span>
        <span className="tabular-nums">{fmt2(baseCostAfterDiscount)}</span>
      </div>
      <StockReportColumnControls menus={menus} />
      <Table mobileLayout="cards">
        <TableHeader>
          <TableRow>
            <TableHead>{menus.render("item", "desktop")}</TableHead>
            <TableHead className="text-end">{menus.render("qty", "desktop")}</TableHead>
            <TableHead className="text-end">{menus.render("rate", "desktop")}</TableHead>
            <TableHead className="text-end">{menus.render("total", "desktop")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {menus.filteredRows.map((line) => {
            const qty = parseFloat(line.qty ?? "0");
            const rate = parseFloat(line.unitRateUsd ?? "0") * discountFactor;
            const total = qty * rate;
            return (
              <TableRow key={line.id} data-testid={"row-sp-line-" + line.id}>
                <TableCell className={total < 0 ? "text-destructive-soft-foreground font-medium" : ""}>
                  {line.description || line.articleCode}
                </TableCell>
                <TableCell className="text-end tabular-nums">
                  {formatNumber(qty, { maximumFractionDigits: 3 })}
                </TableCell>
                <TableCell className={"text-end tabular-nums " + (rate < 0 ? "text-destructive-soft-foreground" : "")}>
                  {fmt4(rate)}
                </TableCell>
                <TableCell className={"text-end tabular-nums font-semibold " + (total < 0 ? "text-destructive-soft-foreground" : "")}>
                  {fmt2(total)}
                </TableCell>
              </TableRow>
            );
          })}
          {menus.filteredRows.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="text-center py-6 text-muted-foreground">
                {menus.active ? "No line items match the column filters" : "No line items"}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
