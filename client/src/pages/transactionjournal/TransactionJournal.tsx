/**
 * All Daybook (Transaction Journal) presentation.
 * All data, filters, voucher actions and pagination continue to be owned by
 * useTransactionJournalModel; these styles are theme-aware.
 */
import { Layers3, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { useTransactionJournalModel } from "./useTransactionJournalModel";
import { JournalFilters } from "./components/JournalFilters";
import { JournalSummaryCards, JournalTypeChips } from "./components/JournalOverview";
import { JournalVoucherList } from "./components/JournalVoucherList";
import { JournalDetailDialog } from "./components/JournalDetailDialog";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog } from "@/i18n/catalog/transaction-journal";

export default function TransactionJournal({ defaultCompanyId }: { defaultCompanyId?: number } = {}) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  const model = useTransactionJournalModel(defaultCompanyId);

  return (
    <div className="flex min-w-0 flex-col gap-4 pb-6" data-testid="transaction-journal-page">
      <PageHeader
        title={
          <>
            <span className="sr-only">{t("transaction-journal.allDaybook")} </span>
            {t("transaction-journal.transactionJournal")}
          </>
        }
        subtitle={t("transaction-journal.allTransactionsAcrossCompanies")}
        icon={<Layers3 className="h-5 w-5" aria-hidden="true" />}
      >
        <Button
          variant="outline"
          size="sm"
          onClick={voidAsync(() => model.refetch())}
          disabled={model.isFetching}
          className="h-9 gap-2 rounded-xl border-violet-200/80 bg-white/75 shadow-sm hover:bg-violet-50 dark:border-white/15 dark:bg-white/5 dark:hover:bg-white/10"
          data-testid="button-refresh-journal"
        >
          <RefreshCw
            className={`h-4 w-4 ${model.isFetching ? "animate-spin" : ""}`}
            data-testid={model.isFetching ? "icon-refreshing" : undefined}
          />
          {t("transaction-journal.refresh")}
        </Button>
      </PageHeader>

      <JournalFilters model={model} />
      <JournalTypeChips model={model} />
      <JournalSummaryCards model={model} />
      <JournalVoucherList model={model} />
      <JournalDetailDialog model={model} />
    </div>
  );
}
