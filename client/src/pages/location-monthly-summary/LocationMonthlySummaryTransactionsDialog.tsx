// Extracted from ./LocationMonthlySummary.tsx
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import type { Dispatch, SetStateAction } from "react";
import type { useLocationMonthlySummaryState } from "./useLocationMonthlySummaryState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { monthlySummaryCatalog } from "@/i18n/catalog/monthly-summary";

export function LocationMonthlySummaryTransactionsDialog({
  detailOpen,
  setDetailOpen,
  detailDirection,
  detailMonthName,
  detailYear,
  data,
  detailQuery,
  mobileCardsSecondary,
  formatAmount,
}: {
  detailOpen: boolean;
  setDetailOpen: Dispatch<SetStateAction<boolean>>;
  detailDirection: "in" | "out";
  detailMonthName: string;
  detailYear: number;
  data: ReturnType<typeof useLocationMonthlySummaryState>["data"];
  detailQuery: ReturnType<typeof useLocationMonthlySummaryState>["detailQuery"];
  mobileCardsSecondary: ReturnType<typeof useLocationMonthlySummaryState>["mobileCardsSecondary"];
  formatAmount: ReturnType<typeof useLocationMonthlySummaryState>["formatAmount"];
}) {
  const { t, tNode } = useModuleTranslation(monthlySummaryCatalog);
  return (
    <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
      <DialogContent className="max-w-2xl flex flex-col" style={{ maxHeight: "75vh" }}>
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2">
            {detailDirection === "in" ? (
              <span className="text-success-soft-foreground">{t("monthly-summary.stockIn")}</span>
            ) : (
              <span className="text-destructive-soft-foreground">{t("monthly-summary.stockOut")}</span>
            )}
            <span className="text-muted-foreground font-normal">—</span>
            <span>
              {detailMonthName} {detailYear}
            </span>
          </DialogTitle>
          <DialogDescription>
            {data?.stockItem?.name} · {data?.location?.name}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-auto min-h-0 border rounded-md">
          {detailQuery.isLoading ? (
            <div className="space-y-2 p-4">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : detailQuery.isError ? (
            <ErrorState
              onAction={() => void detailQuery.refetch()}
              actionLabel={t("monthly-summary.tryAgain")}
              className="m-4"
            />
          ) : (
            (() => {
              const rows = detailQuery.data?.[`${detailDirection}Transactions`] ?? [];

              const typeBadgeClass = (type: string) => {
                if (type === "Sale") return "bg-destructive-soft text-destructive-soft-foreground";
                if (type.startsWith("Transfer In")) return "bg-success-soft text-success-soft-foreground";
                if (type.startsWith("Transfer Out")) return "bg-warning-soft text-warning-soft-foreground";
                if (type.startsWith("Adjustment"))
                  return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300";
                if (type === "Credit Note")
                  return "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300";
                return "bg-muted text-muted-foreground";
              };

              if (!rows.length) {
                return <EmptyState title={t("monthly-summary.noTransactionsFoundFor")} className="m-4 py-12" />;
              }

              const totalQty = rows.reduce((s: number, r) => s + (r.qty || 0), 0);
              const totalValue = rows.reduce((s: number, r) => s + (r.value || 0), 0);
              const avgRate = totalQty > 0 ? totalValue / totalQty : 0;

              return (
                <MobileCardsTable {...mobileCardsSecondary.tableProps} className="w-full text-sm border-collapse">
                  <thead className="sticky top-0 z-10 bg-muted border-b">
                    <TransactionsHeadRow />
                  </thead>
                  <tbody>
                    {rows.map((tx, i: number) => (
                      <tr key={i} className="border-b hover:bg-muted/30 transition-colors">
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${typeBadgeClass(tx.type)}`}
                          >
                            {tx.type}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{tx.date}</td>
                        <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{tx.reference}</td>
                        <td className="text-end px-3 py-2 tabular-nums font-medium">
                          {formatNumber(tx.qty || 0, { maximumFractionDigits: 2 })}
                        </td>
                        <td className="text-end px-3 py-2 tabular-nums text-muted-foreground">
                          {formatNumber(tx.rate || 0, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="text-end px-3 py-2 tabular-nums">{formatAmount(tx.value || 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="sticky bottom-0 bg-muted border-t-2 font-semibold">
                    <tr>
                      <td colSpan={3} className="px-3 py-2 text-xs text-muted-foreground">
                        {tNode("monthly-summary.transactionsAvgRate", {
                          count: rows.length,
                          avgRate: formatNumber(avgRate, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
                        })}
                      </td>
                      <td className="text-end px-3 py-2 tabular-nums">
                        {formatNumber(totalQty, { maximumFractionDigits: 2 })}
                      </td>
                      <td />
                      <td className="text-end px-3 py-2 tabular-nums">{formatAmount(totalValue)}</td>
                    </tr>
                  </tfoot>
                </MobileCardsTable>
              );
            })()
          )}
        </div>

        <DialogFooter className="shrink-0 pt-2">
          <Button variant="outline" onClick={() => setDetailOpen(false)}>
            {t("monthly-summary.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TransactionsHeadRow() {
  const { t } = useModuleTranslation(monthlySummaryCatalog);
  return (
    <tr>
      <th className="text-start px-3 py-2 font-medium">{t("monthly-summary.type")}</th>
      <th className="text-start px-3 py-2 font-medium">{t("monthly-summary.date")}</th>
      <th className="text-start px-3 py-2 font-medium">{t("monthly-summary.reference")}</th>
      <th className="text-end px-3 py-2 font-medium">{t("monthly-summary.qty")}</th>
      <th className="text-end px-3 py-2 font-medium">{t("monthly-summary.rate")}</th>
      <th className="text-end px-3 py-2 font-medium">{t("monthly-summary.value")}</th>
    </tr>
  );
}
