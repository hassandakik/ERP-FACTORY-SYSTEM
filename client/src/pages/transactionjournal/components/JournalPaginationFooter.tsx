import { PaginationBar } from "@/components/PaginationBar";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog } from "@/i18n/catalog/transaction-journal";
import type { TransactionJournalModel } from "../useTransactionJournalModel";

export function JournalPaginationFooter({ model }: { model: TransactionJournalModel }) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  return (
    <PaginationBar
      {...model.pager}
      totalPages={model.totalPages}
      total={model.totalVouchers}
      pageSize={model.limit}
      noun={t("transaction-journal.transactions2")}
      ariaLabel={t("transaction-journal.transactionsPages")}
      data-testid="journal-pagination"
    />
  );
}
