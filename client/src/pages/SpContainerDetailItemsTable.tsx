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
  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      <div className="flex justify-between bg-muted/40 px-4 py-3 text-sm font-semibold">
        <span>
          {spc.invoiceNumber} <span className="text-muted-foreground font-normal ml-2">USD</span>
        </span>
        <span className="tabular-nums">{fmt2(baseCostAfterDiscount)}</span>
      </div>
      <Table mobileLayout="cards">
        <TableHeader>
          <TableRow>
            <TableHead>Item Name</TableHead>
            <TableHead className="text-right">Qty</TableHead>
            <TableHead className="text-right">Rate</TableHead>
            <TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(spc.lines ?? []).map((line) => {
            const qty = parseFloat(line.qty ?? "0");
            const rate = parseFloat(line.unitRateUsd ?? "0") * discountFactor;
            const total = qty * rate;
            return (
              <TableRow key={line.id} data-testid={"row-sp-line-" + line.id}>
                <TableCell className={total < 0 ? "text-destructive-soft-foreground font-medium" : ""}>
                  {line.description || line.articleCode}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatNumber(qty, { maximumFractionDigits: 3 })}
                </TableCell>
                <TableCell className={"text-right tabular-nums " + (rate < 0 ? "text-destructive-soft-foreground" : "")}>
                  {fmt4(rate)}
                </TableCell>
                <TableCell className={"text-right tabular-nums font-semibold " + (total < 0 ? "text-destructive-soft-foreground" : "")}>
                  {fmt2(total)}
                </TableCell>
              </TableRow>
            );
          })}
          {spc.lines.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="text-center py-6 text-muted-foreground">
                No line items
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
