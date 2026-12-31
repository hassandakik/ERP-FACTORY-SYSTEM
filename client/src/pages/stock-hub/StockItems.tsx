import {
  useStockItemActionPolicy,
  restrictStockRecordChanges,
  type StockItemActionPolicy,
} from "../stockitems/useStockItemActionPolicy";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { ManageCategoriesDialog } from "../stockitems/ManageCategoriesDialog";
import { ManageGradesDialog } from "../stockitems/ManageGradesDialog";
import { DeleteStockItemsDialog, useDeleteStockItemsDialog } from "../stockitems/DeleteStockItemsDialog";
import {
  AdjustStockDialog,
  AssignCategoryDialog,
  useAdjustStockDialog,
  useAssignCategoryDialog,
} from "../stockitems/StockItemFormDialogs";
import { StockItemRecordDialogs, useStockItemRecordDialogs } from "../stockitems/StockItemRecordDialogs";
import { StockItemsFilterBar, type StockItemsViewMode } from "../stockitems/StockItemsFilterBar";
import { StockItemsToolbar } from "../stockitems/StockItemsToolbar";
import { StockItemsListContent } from "../stockitems/StockItemsView";
import { StockItemsMetrics } from "../stockitems/StockItemsMetrics";
import { SURFACE_CLASS } from "@/components/pageLook";
import type {
  StockItemsListProps,
  StockItemsToolbarActions,
  StockItemSelection,
  StockItemLookups,
} from "../stockitems/stockItemsFeatureTypes";
import {
  useInactiveStockItemCount,
  useStockItemLookups,
  useStockItemSelection,
  useStockItemsPage,
  useStockRateVisibility,
} from "../stockitems/useStockItemsData";
import { useStockItemsExports } from "../stockitems/useStockItemsExports";
import { useStockItemsFilters } from "../stockitems/useStockItemsFilters";
import { useManageCategoriesDialog, useManageGradesDialog } from "../stockitems/useManageTaxonomyDialogs";

const useView = scopedHistoryViewState("stock-items");

export default function StockItems() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const { formatAmount } = useCurrencyContext();
  const [viewMode, setViewMode] = useView<StockItemsViewMode>("viewMode", "list");
  // View Only and Create Only roles cannot change existing stock items.
  const recordChanges = useExistingRecordChangeAccess();
  const actionPolicy = useStockItemActionPolicy(companyId, selectedCompany?.role);

  const rates = useStockRateVisibility(companyId);
  const filters = useStockItemsFilters(companyId);
  const page = useStockItemsPage(companyId, filters);
  const inactiveItems = useInactiveStockItemCount(companyId, filters);
  const lookups = useStockItemLookups();
  const selection = useStockItemSelection(page.displayItems);

  const { records, deleteDialog, assignDialog, adjustDialog, gradesDialog, categoriesDialog, actions } =
    useStockItemPageDialogs(selection, lookups, actionPolicy);
  const exports = useStockItemsExports({
    companyName: selectedCompany?.name,
    filters,
    lookups,
    allowStockRates: rates.accessLoaded && !rates.hideStockRates,
  });

  const list: StockItemsListProps = {
    page,
    filters,
    lookups,
    selection,
    rowActions: { openDetails: records.openDetails, openEdit: records.openEdit },
    recordChanges: restrictStockRecordChanges(recordChanges, actionPolicy?.edit),
  };

  return (
    <div className="stock-items-page flex flex-col gap-5 px-2 pb-5 sm:px-4 sm:py-4 md:px-6">
      <StockItemsToolbar
        selectedCount={selection.selectedIds.length}
        recordChanges={recordChanges}
        actions={actions}
        exports={exports}
      />
      <StockItemsMetrics
        totalItems={page.totalItems}
        inactiveItems={inactiveItems}
        categoryCount={lookups.stockCategories.length}
      />
      <div className={SURFACE_CLASS}>
        <div className="flex flex-col gap-3 border-b p-3 sm:p-4">
          <StockItemsFilterBar
            companyId={companyId}
            filters={filters}
            lookups={lookups}
            viewMode={viewMode}
            setViewMode={setViewMode}
          />
        </div>
        <StockItemsListContent
          list={list}
          companyId={companyId}
          viewMode={viewMode}
          formatAmount={formatAmount}
          hideStockRates={rates.hideStockRates}
        />
      </div>

      <StockItemRecordDialogs {...records.dialogProps} financialFields={rates.financialFields} companyId={companyId} />
      <DeleteStockItemsDialog {...deleteDialog.dialogProps} />
      <AssignCategoryDialog {...assignDialog.dialogProps} />
      <AdjustStockDialog {...adjustDialog.dialogProps} />
      <ManageGradesDialog {...gradesDialog.dialogProps} />
      <ManageCategoriesDialog {...categoriesDialog.dialogProps} />
    </div>
  );
}

function useStockItemPageDialogs(
  selection: StockItemSelection,
  lookups: StockItemLookups,
  actionPolicy: StockItemActionPolicy | undefined
) {
  const records = useStockItemRecordDialogs();
  const deleteDialog = useDeleteStockItemsDialog(selection, actionPolicy !== undefined);
  const assignDialog = useAssignCategoryDialog(selection, lookups.stockCategories);
  const adjustDialog = useAdjustStockDialog(lookups.locations);
  const gradesDialog = useManageGradesDialog(lookups.stockGrades);
  const categoriesDialog = useManageCategoriesDialog(lookups.stockCategories);
  const actions: StockItemsToolbarActions = {
    pilot: actionPolicy,
    openAssignCategory: assignDialog.open,
    openDelete: deleteDialog.open,
    openCreate: records.openCreate,
    openImport: records.openImport,
    openAdjust: adjustDialog.open,
    openManageGrades: gradesDialog.open,
    openManageCategories: categoriesDialog.open,
  };
  return { records, deleteDialog, assignDialog, adjustDialog, gradesDialog, categoriesDialog, actions };
}
