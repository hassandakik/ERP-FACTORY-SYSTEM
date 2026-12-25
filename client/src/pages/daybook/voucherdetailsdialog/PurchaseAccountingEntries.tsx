import Decimal from "decimal.js";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { ViewVoucherEntry } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

export function purchaseAccountingEntries(entries: ViewVoucherEntry[]): ViewVoucherEntry[] {
  // The view-entries API also returns synthetic purchase-item debit amounts.
  // Those are invoice details, not accounting postings, and must never be summed here.
  return entries.filter((entry) => !entry.isPurchaseItem && !entry.isStockItem && !entry.stockItemId);
}

export function PurchaseAccountingEntries({
  entries,
  entryBalances,
}: {
  entries: ViewVoucherEntry[];
  entryBalances: Record<number, string>;
}) {
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  const rows = purchaseAccountingEntries(entries);
  if (rows.length === 0) return null;

  const debit = rows.reduce((total, row) => total.plus(row.debitAmount || "0"), new Decimal(0));
  const credit = rows.reduce((total, row) => total.plus(row.creditAmount || "0"), new Decimal(0));
  const displaySide = (amount: string) => (new Decimal(amount || "0").isZero() ? "—" : formatDisplayUsd(amount));

  return (
    <section
      className="border-b"
      aria-label={t("daybook.purchaseAccounting")}
      data-testid="purchase-accounting-entries"
    >
      <div className="flex flex-wrap items-center justify-between gap-1 px-4 py-2 bg-muted/20">
        <h4 className="text-sm font-semibold">{t("daybook.accountingEntries")}</h4>
        <span className="text-xs text-muted-foreground">{t("daybook.postedAmountsDisplay")}</span>
      </div>
      <Table mobileLayout="cards">
        <TableHeader>
          <TableRow>
            <TableHead>{t("daybook.account")}</TableHead>
            <TableHead className="text-end">{t("daybook.debit")}</TableHead>
            <TableHead className="text-end">{t("daybook.credit")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((entry) => (
            <TableRow key={entry.id} data-testid={`purchase-accounting-row-${entry.id}`}>
              <TableCell className="py-2">
                <div className="font-medium break-words">{entry.accountName || t("daybook.unknownAccount")}</div>
                {entryBalances[entry.id] !== undefined && (
                  <div className="text-xs text-muted-foreground">
                    {tNode("daybook.currentBalance", {
                      entryBalances: <span className="font-mono">{formatDisplayUsd(entryBalances[entry.id])}</span>,
                    })}
                  </div>
                )}
              </TableCell>
              <TableCell className="text-end font-mono tabular-nums whitespace-nowrap py-2">
                {displaySide(entry.debitAmount)}
              </TableCell>
              <TableCell className="text-end font-mono tabular-nums whitespace-nowrap py-2">
                {displaySide(entry.creditAmount)}
              </TableCell>
            </TableRow>
          ))}
          <TableRow className="bg-muted/30 font-semibold">
            <TableCell className="py-2">{t("daybook.total")}</TableCell>
            <TableCell className="text-end font-mono tabular-nums py-2">{formatDisplayUsd(debit.toFixed(2))}</TableCell>
            <TableCell className="text-end font-mono tabular-nums py-2">
              {formatDisplayUsd(credit.toFixed(2))}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </section>
  );
}
