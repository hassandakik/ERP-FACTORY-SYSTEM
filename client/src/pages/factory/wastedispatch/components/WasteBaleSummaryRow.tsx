// Extracted from ./WasteBaleGroupTable.tsx
import { TableCell, TableRow } from "@/components/ui/table";
import { fmtKg } from "../utils";
import { WasteDispatchViewingAmount } from "../WasteDispatchViewingAmount";
import type { useWasteDispatchModel } from "../useWasteDispatchModel";

export type WasteDispatchModel = ReturnType<typeof useWasteDispatchModel>;

export function WasteBaleSummaryRow({
  summaryTotals,
  totalProducts,
}: Pick<WasteDispatchModel, "summaryTotals"> & { totalProducts: number }) {
  return (
    <TableRow className="border-t-2 border-warning-soft-border bg-orange-50/70 font-bold dark:bg-orange-500/10">
      <TableCell className="px-3 py-2" />
      <TableCell className="px-3 py-2 text-xs" colSpan={2}>
        TOTAL — {totalProducts} product{totalProducts !== 1 ? "s" : ""}
      </TableCell>
      <TableCell className="px-3 py-2 text-end text-xs">{summaryTotals.bales}</TableCell>
      <TableCell className="px-3 py-2 text-end text-xs">{fmtKg(summaryTotals.weight)}</TableCell>
      <TableCell className="px-3 py-2 text-end text-xs text-muted-foreground">
        {summaryTotals.bales > 0 ? (
          <WasteDispatchViewingAmount value={summaryTotals.cost / summaryTotals.bales} positiveOnly />
        ) : (
          "—"
        )}
      </TableCell>
      <TableCell className="px-3 py-2 text-end text-xs">
        <WasteDispatchViewingAmount value={summaryTotals.cost} positiveOnly />
      </TableCell>
    </TableRow>
  );
}
