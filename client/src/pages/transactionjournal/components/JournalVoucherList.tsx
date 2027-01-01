/**
 * The All Daybook voucher list: header controls (hide amounts, hidden rows),
 * the desktop table, the mobile card list and the shared PaginationBar.
 *
 * Keeps the original test IDs, actions and conditional Amount column while
 * displaying company and voucher-type headers over server-grouped rows.
 */
import { AlertCircle, Eye, EyeOff, ListFilter, RefreshCw, X } from "lucide-react";
import { JournalPaginationFooter } from "./JournalPaginationFooter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { journalRowKey, journalRowProps, journalRows, journalVoucherColumns } from "./journalVoucherColumns";
import type { TransactionJournalModel } from "../useTransactionJournalModel";
import { emptyStateText, MobileCards } from "./JournalVoucherListParts";
import { voidAsync } from "@/lib/voidAsync";
import { JournalColumnFilters } from "./JournalColumnFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog } from "@/i18n/catalog/transaction-journal";

function DesktopTable({ model }: { model: TransactionJournalModel }) {
  const { hiddenRowIds, isLoading, showHidden, visibleVouchers } = model;
  return (
    // A phone on its side is wider than md; it keeps the phone cards.
    <div className="hidden md:block phone-land:hidden">
      <div className="table-responsive px-3 pb-3 sm:px-4">
        <DataTable
          mobileLayout="scroll"
          className="overflow-hidden rounded-xl text-sm"
          columns={journalVoucherColumns(model)}
          rows={journalRows(visibleVouchers)}
          rowKey={journalRowKey}
          rowProps={(row) => journalRowProps(row, showHidden && hiddenRowIds.has(row.voucher.id))}
          loading={isLoading}
          emptyMessage={emptyStateText(model)}
        />
      </div>
    </div>
  );
}

function ListHeader({ model }: { model: TransactionJournalModel }) {
  const { t, tNode } = useModuleTranslation(transactionJournalCatalog);
  const { hideAmounts, hiddenRowIds, showHidden } = model;
  return (
    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 px-4 pb-3 pt-4 sm:px-5">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand-soft-foreground">
          <ListFilter className="h-4 w-4" />
        </span>
        <CardTitle className="text-base font-bold tracking-tight">
          {t("transaction-journal.transactions")}
          {!model.isLoading && (
            <span className="ms-2 text-sm font-normal text-muted-foreground">
              {tNode("transaction-journal.total", { totalVouchers: model.totalVouchers.toLocaleString() })}
            </span>
          )}
        </CardTitle>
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
    </CardHeader>
  );
}

export function JournalVoucherList({ model }: { model: TransactionJournalModel }) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  if (model.error) {
    const message =
      model.error instanceof Error ? model.error.message : t("transaction-journal.unableToLoadTransactions");
    return (
      <Card className="overflow-hidden rounded-2xl border-border/80 bg-card/90 shadow-sm">
        <CardContent
          className="flex flex-col items-center justify-center gap-3 py-12 text-center"
          data-testid="journal-error"
        >
          <AlertCircle className="h-8 w-8 text-destructive" />
          <div>
            <p className="font-medium">{t("transaction-journal.couldNotLoadAll")}</p>
            <p className="mt-1 text-sm text-muted-foreground">{message}</p>
          </div>
          <Button variant="outline" onClick={voidAsync(() => model.refetch())} data-testid="button-journal-retry">
            <RefreshCw className="me-2 h-4 w-4" />
            {t("transaction-journal.retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden rounded-2xl border-border/80 bg-card/90 shadow-sm">
      <ListHeader model={model} />
      <CardContent className="p-0">
        <JournalColumnFilters model={model} />
        <DesktopTable model={model} />
        <MobileCards model={model} />
        <JournalPaginationFooter model={model} />
      </CardContent>
    </Card>
  );
}
