// Extracted from ./FactoryDaybookTable.tsx
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import {
  formatDaybookOriginal,
  formatDaybookViewAmount,
  sumDaybookViewAmounts,
  type DaybookMoney,
} from "./daybookViewMoney";
import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { mergeBaleEntries } from "./daybookUtils";
import type { CondensedRow, FactoryDaybookModel } from "./useFactoryDaybookModel";

function groupMoney(row: CondensedRow): DaybookMoney[] {
  return row.entries?.length
    ? row.entries
    : [
        {
          currencyCode: row.currencyCode,
          amountCurrency: row.totalAmountCurrency,
          amountUsd: row.totalAmountUsd,
        },
      ];
}

export function ViewingEquivalent({
  rows,
  projection,
}: {
  rows: readonly CondensedRow[];
  projection?: UsdReportProjection;
}) {
  if (
    !projection ||
    rows.every((row) => normalizeAccountingCurrencyAlias(row.currencyCode) === projection.currencyCode)
  )
    return null;
  const value = sumDaybookViewAmounts(rows.flatMap(groupMoney), projection);
  return (
    <span
      className="block text-xs text-muted-foreground whitespace-nowrap tabular-nums"
      data-testid="daybook-view-equivalent"
    >
      View: {formatDaybookViewAmount(value, projection)}
    </span>
  );
}

export function BaleSummaryRow({ row, model }: { row: CondensedRow; model: FactoryDaybookModel }) {
  return (
    <TableRow className="bg-muted/20">
      <TableCell className="sticky start-0 z-10 bg-inherit ps-16 text-sm">
        {row.count} bale{row.count !== 1 ? "s" : ""}
      </TableCell>
      <TableCell />
      <TableCell className="text-end">
        <div className="flex items-center justify-end gap-1">
          {model.showAmounts && (
            <span className="whitespace-nowrap font-mono text-sm font-medium tabular-nums">
              {formatDaybookOriginal(row.totalAmountCurrency, row.currencyCode)}
              <ViewingEquivalent rows={[row]} projection={model.exportProjection} />
            </span>
          )}
          {row.entries.length > 0 && (
            <Button
              size="icon"
              variant="ghost"
              className="h-6 w-6"
              title="View details"
              aria-label="View details"
              onClick={(e) => {
                e.stopPropagation();
                model.setViewEntry(mergeBaleEntries(row.entries));
              }}
              data-testid="button-view-bale-summary"
            >
              <Eye className="h-3 w-3" />
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
