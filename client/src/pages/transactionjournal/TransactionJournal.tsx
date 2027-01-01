/**
 * All Daybook (Transaction Journal) presentation.
 * All data, filters, voucher actions and pagination continue to be owned by
 * useTransactionJournalModel; these styles are theme-aware.
 */
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { PLAIN_HEADER_CLASS, SURFACE_CLASS } from "@/components/pageLook";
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
      <div className={PLAIN_HEADER_CLASS}>
        <PageHeader
          title={t("transaction-journal.allDaybook")}
          subtitle={t("transaction-journal.allTransactionsAcrossCompanies")}
        >
          <Button
            variant="outline"
            onClick={voidAsync(() => model.refetch())}
            disabled={model.isFetching}
            className="gap-2"
            data-testid="button-refresh-journal"
          >
            <RefreshCw
              className={`h-4 w-4 ${model.isFetching ? "animate-spin" : ""}`}
              data-testid={model.isFetching ? "icon-refreshing" : undefined}
            />
            {t("transaction-journal.refresh")}
          </Button>
        </PageHeader>
      </div>

      <JournalSummaryCards model={model} />
      <div className={SURFACE_CLASS}>
        <div className="space-y-3 border-b p-3 sm:p-4">
          <JournalFilters model={model} />
          <JournalTypeChips model={model} />
        </div>
        <JournalVoucherList model={model} />
      </div>
      <JournalDetailDialog model={model} />
    </div>
  );
}
