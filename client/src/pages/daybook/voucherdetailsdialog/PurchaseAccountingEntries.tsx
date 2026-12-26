import Decimal from "decimal.js";
import { DataTable } from "@/components/ui/data-table";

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
      <DataTable
        columns={[
          {
            id: "account",
            header: t("daybook.account"),
            className: "py-2",
            cell: (entry) => (
              <>
                <div className="font-medium break-words">{entry.accountName || t("daybook.unknownAccount")}</div>
                {entryBalances[entry.id] !== undefined && (
                  <div className="text-xs text-muted-foreground">
                    {tNode("daybook.currentBalance", {
                      entryBalances: <span className="font-mono">{formatDisplayUsd(entryBalances[entry.id])}</span>,
                    })}
                  </div>
                )}
              </>
            ),
            footer: t("daybook.total"),
            footerClassName: "py-2",
          },
          {
            id: "debit",
            header: t("daybook.debit"),
            numeric: true,
            className: "font-mono py-2",
            cell: (entry) => displaySide(entry.debitAmount),
            footer: formatDisplayUsd(debit.toFixed(2)),
            footerClassName: "font-mono py-2",
          },
          {
            id: "credit",
            header: t("daybook.credit"),
            numeric: true,
            className: "font-mono py-2",
            cell: (entry) => displaySide(entry.creditAmount),
            footer: formatDisplayUsd(credit.toFixed(2)),
            footerClassName: "font-mono py-2",
          },
        ]}
        rows={rows}
        rowKey={(entry) => entry.id}
        rowProps={(entry) => ({ "data-testid": `purchase-accounting-row-${entry.id}` })}
      />
    </section>
  );
}
