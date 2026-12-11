// Extracted from ./ViewEntryModal.tsx
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/formatNumber";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { DaybookEntryAmount } from "./DaybookEntryAmount";
import { groupBaleStockUsd } from "./groupBaleStockUsd";
import type { DaybookEntry } from "./types";
import type { BaleMeta } from "@/pages/factory/daybook/types";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export function ViewEntryBaleStockSection({
  badgeVariant,
  badgeClass,
  formatDisplayDate,
  entry,
  bales,
}: {
  badgeVariant: "default" | "secondary" | "destructive" | "outline";
  badgeClass: string | undefined;
  formatDisplayDate: (d: string) => string;
  entry: DaybookEntry;
  bales: BaleMeta[];
}) {
  const formatUsd = useDisplayUsdFormatter();
  const sortedGroups = groupBaleStockUsd(bales, entry.amountUsd);
  return (
    <>
      <DialogHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <DialogTitle>Bale Stock Entry</DialogTitle>
          <Badge variant={badgeVariant} className={badgeClass}>
            Bale Stock Entry
          </Badge>
        </div>
        <DialogDescription>
          {formatDisplayDate(entry.txDate + "T00:00:00")} · Production price per bale ·{" "}
          {formatNumber(bales.reduce((sum, bale) => sum + (Number(bale.weightKg) || 0), 0))} kg
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="rounded-md border overflow-hidden">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="bg-muted/40 border-b">
                <th className="text-start px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Item
                </th>
                <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Qty
                </th>
                <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Total Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedGroups.map(([name, stats]) => (
                <tr key={name} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{name}</td>
                  <td className="px-3 py-2 text-end font-mono">{stats.count}</td>
                  <td className="px-3 py-2 text-end font-mono">
                    {formatUsd(stats.totalAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-muted/50 border-t font-semibold">
                <td className="px-3 py-2 text-xs">Total</td>
                <td className="px-3 py-2 text-end font-mono">{bales.length}</td>
                <td className="px-3 py-2 text-end font-mono">
                  <DaybookEntryAmount entry={entry} />
                </td>
              </tr>
            </tfoot>
          </MobileCardsTable>
        </div>
      </div>
    </>
  );
}
