import { useMemo } from "react";
import { Package, Lock } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { queryClient } from "@/lib/queryClient";
import { BaleWeightEditDialog } from "@/components/BaleWeightEditDialog";
import { BalesHistoryOverview } from "./components/BalesHistoryOverview";
import { BalesHistoryDialog1 } from "./components/BalesHistoryDialog1";
import { BalesHistoryDialog2 } from "./components/BalesHistoryDialog2";
import { BalesHistoryDialog3 } from "./components/BalesHistoryDialog3";
import { BalesHistoryDialog4 } from "./components/BalesHistoryDialog4";
import { BalesHistoryDialog5 } from "./components/BalesHistoryDialog5";
import { useBalesHistoryState, type EmbeddablePageProps } from "./useBalesHistoryState";
import { BalesHistorySection, BalesHistoryRemovalAuthFields } from "./BalesHistorySection";
import { BalesHistoryBulkActions } from "./BalesHistoryBulkActions";
import { BalesHistoryTable } from "./BalesHistoryTable";
import { BalesHistoryColumnFilters } from "./BalesHistoryColumnFilters";
import { BalesHistoryPagination } from "./BalesHistoryPagination";
import type { BaleRow } from "./useBalesHistoryModelTypes";
import { API } from "@/lib/api/endpoints";
import { BaleResults } from "./BaleResults";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

function useSelectedInStockIds(rows: BaleRow[] | null, selected: Set<number>) {
  return useMemo(() => {
    if (!rows || selected.size === 0) return [];
    const inStock = new Set(rows.filter(({ bale }) => bale.status === "IN_STOCK").map(({ bale }) => bale.id));
    return Array.from(selected).filter((id) => inStock.has(id));
  }, [rows, selected]);
}

/** `embedded`: rendered as the Bales hub "History" tab, whose PageHeader already titles the page. */
export default function BalesHistory(props: EmbeddablePageProps) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const {
    AdminDialog,
    authError,
    balesData,
    bulkStatus,
    bulkUpdateNamesMutation,
    bulkUpdateStatus,
    canChangeExistingRecords,
    columnRules,
    currentPage,
    dateFilter,
    downloadExport,
    editingNameId,
    editingNameValue,
    embedded,
    expandedGroups,
    filtered,
    groupedFiltered,
    handleReprint,
    importingNames,
    isLoading,
    mhd,
    model,
    myAccess,
    nameInputRef,
    namesFileRef,
    reimportFileRef,
    reimportMutation,
    reimporting,
    removeDialogOpen,
    removeMutation,
    saveEditName,
    searchTerm,
    selectedIds,
    serverTotal,
    serverTotalPages,
    setAuthError,
    setBulkStatus,
    setCurrentPage,
    setDateFilter,
    setDeleteConfirm,
    setEditingNameId,
    setEditingNameValue,
    setImportingNames,
    setReimporting,
    setRemoveDialogOpen,
    setRepackConfirm,
    setReturnToStockBale,
    setSearchTerm,
    setSelectedIds,
    setStatusFilter,
    setSupervisorPassword,
    setSupervisorUsername,
    setWeightEditBale,
    startEditName,
    statusFilter,
    supervisorPassword,
    supervisorUsername,
    toggleGroup,
    toggleSelect,
    toggleSelectAll,
    updateStatus,
    weightEditBale,
    wrapAdminAction,
  } = useBalesHistoryState(props);

  const selectedInStockIds = useSelectedInStockIds(balesData, selectedIds);

  return (
    <div className="bales-history-modern">
      {!embedded && (
        <PageHeader
          title={t("factory-stock.bales2")}
          subtitle={t("factory-stock.stockHistoryStatusManagement")}
          icon={<Package className="h-5 w-5" />}
        />
      )}
      {isLoading ? <Skeleton className="h-24 w-full" /> : <BalesHistoryOverview model={model} />}

      {/* ── Main table card ── */}
      <div className="bales-modern-table-card">
        {/* Toolbar */}
        <BalesHistorySection
          bulkUpdateNamesMutation={bulkUpdateNamesMutation}
          canChangeExistingRecords={canChangeExistingRecords}
          dateFilter={dateFilter}
          scopeKey={`bales-history:${model.selectedCompany?.id}`}
          downloadExport={downloadExport}
          importingNames={importingNames}
          namesFileRef={namesFileRef}
          reimportFileRef={reimportFileRef}
          reimportMutation={reimportMutation}
          reimporting={reimporting}
          searchTerm={searchTerm}
          setDateFilter={setDateFilter}
          setImportingNames={setImportingNames}
          setReimporting={setReimporting}
          setSearchTerm={setSearchTerm}
          setStatusFilter={setStatusFilter}
          statusFilter={statusFilter}
        />

        <BalesHistoryColumnFilters rules={columnRules} shown={serverTotal} />

        {/* Selection action bar */}
        {!isLoading && selectedIds.size > 0 && (
          <BalesHistoryBulkActions
            selectedIds={selectedIds}
            canChangeExistingRecords={canChangeExistingRecords}
            bulkStatus={bulkStatus}
            setBulkStatus={setBulkStatus}
            bulkUpdateStatus={bulkUpdateStatus}
            wrapAdminAction={wrapAdminAction}
            inStockSelectedCount={selectedInStockIds.length}
            setRemoveDialogOpen={setRemoveDialogOpen}
            setSupervisorUsername={setSupervisorUsername}
            setSupervisorPassword={setSupervisorPassword}
            setAuthError={setAuthError}
            setSelectedIds={setSelectedIds}
          />
        )}

        <BaleResults isLoading={isLoading} isEmpty={filtered.length === 0} searchTerm={searchTerm}>
          <BalesHistoryTable
            filtered={filtered}
            selectedIds={selectedIds}
            toggleSelectAll={toggleSelectAll}
            canChangeExistingRecords={canChangeExistingRecords}
            editingNameId={editingNameId}
            editingNameValue={editingNameValue}
            expandedGroups={expandedGroups}
            groupedFiltered={groupedFiltered}
            handleReprint={handleReprint}
            mhd={mhd}
            myAccess={myAccess}
            nameInputRef={nameInputRef}
            saveEditName={saveEditName}
            setDeleteConfirm={setDeleteConfirm}
            setEditingNameId={setEditingNameId}
            setEditingNameValue={setEditingNameValue}
            setRepackConfirm={setRepackConfirm}
            setReturnToStockBale={setReturnToStockBale}
            setSelectedIds={setSelectedIds}
            setWeightEditBale={setWeightEditBale}
            startEditName={startEditName}
            toggleGroup={toggleGroup}
            toggleSelect={toggleSelect}
            updateStatus={updateStatus}
            wrapAdminAction={wrapAdminAction}
          />
        </BaleResults>

        {/* ── Pagination ── */}
        <BalesHistoryPagination
          page={currentPage}
          pages={serverTotalPages}
          total={serverTotal}
          setPage={setCurrentPage}
        />
      </div>

      {/* ── Remove from Stock Dialog ── */}
      <Dialog open={removeDialogOpen} onOpenChange={setRemoveDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="h-5 w-5" />
              {t("factory-stock.supervisorAuthorizationRequire")}
            </DialogTitle>
            <DialogDescription>
              {tNode("factory-stock.removingInStockBale", { count: selectedInStockIds.length })}
            </DialogDescription>
          </DialogHeader>
          <BalesHistoryRemovalAuthFields
            authError={authError}
            setAuthError={setAuthError}
            setSupervisorPassword={setSupervisorPassword}
            setSupervisorUsername={setSupervisorUsername}
            supervisorPassword={supervisorPassword}
            supervisorUsername={supervisorUsername}
          />
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRemoveDialogOpen(false)}>
              {t("factory-stock.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={!supervisorUsername || !supervisorPassword || removeMutation.isPending}
              onClick={() => {
                removeMutation.mutate({
                  ids: selectedInStockIds,
                  supervisorUsername,
                  supervisorPassword,
                  reason: "Selected in-stock bale removal confirmed by the supervisor",
                });
              }}
              data-testid="button-confirm-remove"
            >
              {removeMutation.isPending ? t("factory-stock.removing") : t("factory-stock.removeFromStock")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BalesHistoryDialog1 model={model} />

      <BalesHistoryDialog2 model={model} />

      <BalesHistoryDialog3 model={model} />

      {/* ── Stock Register Export Dialog ── */}
      <BalesHistoryDialog4 model={model} />
      {/* Return to Stock Dialog */}
      <BalesHistoryDialog5 model={model} />

      {AdminDialog}

      <BaleWeightEditDialog
        bale={weightEditBale}
        onClose={() => setWeightEditBale(null)}
        onSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
          setWeightEditBale(null);
        }}
      />
    </div>
  );
}
