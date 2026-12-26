/**
 * Server-side header rules for All Daybook. The journal is read one server page
 * at a time, so every rule and facet list is evaluated by
 * the All Daybook list endpoint over the whole authorized, toolbar-scoped result
 * before the page and count. Amounts are not offered; the per-company summary
 * cards keep the toolbar scope.
 */
import { Button } from "@/components/ui/button";
import { ColumnFilterToolbar } from "@/pages/stock-ledger/columnFilterParts";
import { ServerHeaderFilterMenu } from "@/pages/stock-ledger/ServerHeaderFilterMenu";
import {
  globalJournalColumnContract as contract,
  globalJournalColumnFields,
  globalJournalColumnKinds,
  globalJournalColumnLabels,
} from "@shared/globalJournalColumnHeaders";
import type { TransactionJournalModel } from "../useTransactionJournalModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog } from "@/i18n/catalog/transaction-journal";

export function JournalColumnFilters({ model }: { model: TransactionJournalModel }) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  const { columnFilters } = model;
  return (
    <div className="px-3 pt-1 sm:px-4">
      <ColumnFilterToolbar testId="journal-column-filters" label={t("transaction-journal.allDaybookColumnFilters")}>
        {globalJournalColumnFields.map((field) => (
          <ServerHeaderFilterMenu
            key={field}
            field={field}
            contract={contract}
            label={globalJournalColumnLabels[field]}
            kind={globalJournalColumnKinds[field]}
            state={columnFilters}
            testId={`journal-column-desktop-${field}`}
            facetKey="journal-header-facet"
            fallbackError={t("transaction-journal.couldNotLoadAll2")}
          />
        ))}
        {columnFilters.query && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs"
            onClick={() => columnFilters.setQuery("")}
            data-testid="journal-column-filters-clear"
          >
            {t("transaction-journal.clearColumnFilters")}
          </Button>
        )}
      </ColumnFilterToolbar>
    </div>
  );
}
