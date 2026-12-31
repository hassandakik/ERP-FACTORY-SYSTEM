import { formatDate } from "@/lib/format";
/**
 * The All Daybook voucher list: header controls (hide amounts, hidden rows),
 * the desktop table, the mobile card list and the shared PaginationBar.
 *
 * Keeps the original test IDs, actions and conditional Amount column.
 */
import { AlertCircle, ChevronRight, Eye, EyeOff, RefreshCw, X } from "lucide-react";
import { JournalPaginationFooter } from "./JournalPaginationFooter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BLUE_HEAD_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { companyColor, formatAmount } from "../utils";
import { VoucherTypeBadge } from "./VoucherTypeBadge";
import type { TransactionJournalModel } from "../useTransactionJournalModel";
import { emptyStateText, RowActions, MobileCards } from "./JournalVoucherListParts";
import { voidAsync } from "@/lib/voidAsync";
import { JournalColumnFilters } from "./JournalColumnFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog } from "@/i18n/catalog/transaction-journal";

function DesktopTable({ model }: { model: TransactionJournalModel }) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  const { hideAmounts, isLoading, visibleVouchers } = model;
  return (
    <div className="hidden md:block">
      <div className={cn("table-responsive", BLUE_HEAD_CLASS)}>
        {/* Phone landscape is wider than md; the rows restack as cards there too. */}
        <Table mobileLayout="cards" className="text-sm">
          <JournalTableHeader hideAmounts={hideAmounts} />
          <TableBody>
            {isLoading ? (
              Array.from({ length: 10 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: hideAmounts ? 5 : 6 }).map((__, j) => (
                    <TableCell key={j}>
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : visibleVouchers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={hideAmounts ? 5 : 6} className="text-center py-12 text-muted-foreground">
                  {emptyStateText(model)}
                </TableCell>
              </TableRow>
            ) : (
              visibleVouchers.map((v) => {
                const isHidden = model.hiddenRowIds.has(v.id);
                return (
                  <TableRow
                    key={`${v.entryType || "voucher"}-${v.id}`}
                    data-testid={`row-voucher-${v.id}`}
                    className={`border-b border-border transition-colors hover:bg-muted/40 ${isHidden && model.showHidden ? "opacity-50" : ""}`}
                  >
                    <TableCell className="whitespace-nowrap py-2.5 text-xs font-medium text-muted-foreground">
                      {formatDate(v.voucherDate)}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`inline-block max-w-[140px] truncate rounded-md px-2 py-1 text-xs font-semibold ${companyColor(v.companyId)}`}
                      >
                        {v.companyName}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1 flex-wrap">
                        <VoucherTypeBadge
                          type={v.voucherType}
                          label={v.isImportedPo ? t("transaction-journal.importPo") : undefined}
                        />
                        {v.optional && (
                          <Badge variant="outline" className="text-xs">
                            {t("transaction-journal.optional")}
                          </Badge>
                        )}
                        {v.deletedAt && (
                          <Badge variant="destructive" className="text-xs">
                            {t("transaction-journal.deleted")}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-xs py-2.5 text-sm text-foreground">
                      <div className="flex items-center gap-1 truncate">
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 rtl:-scale-x-100" />
                        <span className="truncate">{v.description || v.narration || "—"}</span>
                      </div>
                    </TableCell>
                    {!hideAmounts && (
                      <TableCell className="py-2.5 text-end font-mono text-sm font-semibold tabular-nums text-foreground dark:text-white">
                        <span className="text-xs text-muted-foreground me-1">{v.currency}</span>
                        {formatAmount(v.totalAmount)}
                      </TableCell>
                    )}
                    <TableCell>
                      <div className="flex items-center justify-center gap-0.5">
                        <RowActions voucher={v} model={model} suffix="" />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function ListHeader({ model }: { model: TransactionJournalModel }) {
  const { t, tNode } = useModuleTranslation(transactionJournalCatalog);
  const { hideAmounts, hiddenRowIds, showHidden } = model;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-3 pt-4 sm:px-5">
      <div className="flex w-full flex-wrap items-center gap-2">
        <h2 className="me-auto text-base font-semibold">
          {t("transaction-journal.transactions")}
          {!model.isLoading && (
            <span className="ms-2 text-sm font-normal text-muted-foreground">
              {tNode("transaction-journal.total", { totalVouchers: model.totalVouchers.toLocaleString() })}
            </span>
          )}
        </h2>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-muted-foreground"
          onClick={model.toggleHideAmounts}
          title={hideAmounts ? t("transaction-journal.showAmounts") : t("transaction-journal.hideAmounts")}
          data-testid="button-toggle-hide-amounts"
        >
          {hideAmounts ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {hideAmounts ? t("transaction-journal.amountsHidden") : t("transaction-journal.hideAmounts")}
        </Button>
        <Button
          variant={showHidden ? "secondary" : "outline"}
          size="sm"
          className="gap-1.5 text-muted-foreground"
          onClick={() => model.setShowHidden((v) => !v)}
          disabled={hiddenRowIds.size === 0}
          title={
            hiddenRowIds.size === 0
              ? t("transaction-journal.noHiddenRows")
              : showHidden
                ? t("transaction-journal.hideHiddenRows")
                : t("transaction-journal.showHiddenRows", { count: hiddenRowIds.size, size: hiddenRowIds.size })
          }
          data-testid="button-toggle-show-hidden"
        >
          {showHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          {showHidden ? t("transaction-journal.showingHidden") : t("transaction-journal.showHidden")}
          {hiddenRowIds.size > 0 && <Badge className="ms-1 text-xs">{hiddenRowIds.size}</Badge>}
        </Button>
        {hiddenRowIds.size > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={model.clearHiddenRows}
            data-testid="button-clear-hidden-rows"
            title={t("transaction-journal.clearAllHiddenRows")}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}

export function JournalVoucherList({ model }: { model: TransactionJournalModel }) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  if (model.error) {
    const message =
      model.error instanceof Error ? model.error.message : t("transaction-journal.unableToLoadTransactions");
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12 text-center" data-testid="journal-error">
        <AlertCircle className="h-8 w-8 text-destructive" />
        <div>
          <p className="font-medium">{t("transaction-journal.couldNotLoadAll")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{message}</p>
        </div>
        <Button variant="outline" onClick={voidAsync(() => model.refetch())} data-testid="button-journal-retry">
          <RefreshCw className="me-2 h-4 w-4" />
          {t("transaction-journal.retry")}
        </Button>
      </div>
    );
  }

  return (
    <>
      <ListHeader model={model} />
      <JournalColumnFilters model={model} />
      <DesktopTable model={model} />
      <MobileCards model={model} />
      <JournalPaginationFooter model={model} />
    </>
  );
}

function JournalTableHeader({ hideAmounts }: { hideAmounts: boolean }) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  return (
    <TableHeader>
      <TableRow>
        <TableHead className="w-[110px]">{t("transaction-journal.date")}</TableHead>
        <TableHead className="w-[150px]">{t("transaction-journal.company")}</TableHead>
        <TableHead className="w-[160px]">{t("transaction-journal.type")}</TableHead>
        <TableHead>{t("transaction-journal.description")}</TableHead>
        {!hideAmounts && <TableHead className="w-[130px] text-end">{t("transaction-journal.amount")}</TableHead>}
        <TableHead className="w-[120px] text-center">{t("transaction-journal.actions")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
