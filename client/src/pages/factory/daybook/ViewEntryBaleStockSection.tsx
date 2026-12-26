// Extracted from ./ViewEntryModal.tsx
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/formatNumber";
import { DaybookEntryAmount } from "./DaybookEntryAmount";
import { groupBaleStockUsd } from "./groupBaleStockUsd";
import type { DaybookEntry } from "./types";
import type { BaleMeta } from "@/pages/factory/daybook/types";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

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
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const sortedGroups = groupBaleStockUsd(bales, entry.amountUsd);
  return (
    <>
      <DialogHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <DialogTitle>{t("factory-books.baleStockEntry")}</DialogTitle>
          <Badge variant={badgeVariant} className={badgeClass}>
            {t("factory-books.baleStockEntry")}
          </Badge>
        </div>
        <DialogDescription>
          {formatDisplayDate(entry.txDate + "T00:00:00")} ·{" "}
          {formatNumber(bales.reduce((sum, bale) => sum + (Number(bale.weightKg) || 0), 0))} {t("factory-books.kg")}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="rounded-md border overflow-hidden">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="bg-muted/40 border-b">
                <th className="text-start px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  {t("factory-books.item")}
                </th>
                <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  {t("factory-books.qty")}
                </th>
                <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  {t("factory-books.postedAmount")}
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedGroups.map(([name, stats]) => (
                <tr key={name} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{name}</td>
                  <td className="px-3 py-2 text-end font-mono">{stats.count}</td>
                  <td></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-muted/50 border-t font-semibold">
                <td className="px-3 py-2 text-xs">{t("factory-books.total")}</td>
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
