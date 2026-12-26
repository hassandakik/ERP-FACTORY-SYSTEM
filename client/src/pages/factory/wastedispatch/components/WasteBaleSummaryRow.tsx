// Extracted from ./WasteBaleGroupTable.tsx
import { formatFixed } from "@/lib/format";
import { TableCell, TableRow } from "@/components/ui/table";
import { WasteDispatchViewingAmount } from "../WasteDispatchViewingAmount";
import type { useWasteDispatchModel } from "../useWasteDispatchModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export type WasteDispatchModel = ReturnType<typeof useWasteDispatchModel>;

export function WasteBaleSummaryRow({
  summaryTotals,
  totalProducts,
}: Pick<WasteDispatchModel, "summaryTotals"> & { totalProducts: number }) {
  const { tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <TableRow className="border-t-2 border-warning-soft-border bg-warning-soft font-bold">
      <TableCell className="px-3 py-2" />
      <TableCell className="px-3 py-2 text-xs" colSpan={2}>
        {tNode("factory-raw.totalProducts", { count: Number(totalProducts), totalProducts })}
      </TableCell>
      <TableCell className="px-3 py-2 text-end text-xs">{summaryTotals.bales}</TableCell>
      <TableCell className="px-3 py-2 text-end text-xs">{formatFixed(summaryTotals.weight, 1)}</TableCell>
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
