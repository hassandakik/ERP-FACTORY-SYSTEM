import { useMemo, type ReactNode } from "react";
import { Package, ChevronLeft, ChevronRight, Lock } from "lucide-react";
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
import { BalesHistoryOverview } from "./baleshistory/components/BalesHistoryOverview";
import { BalesHistoryDialog1 } from "./baleshistory/components/BalesHistoryDialog1";
import { BalesHistoryDialog2 } from "./baleshistory/components/BalesHistoryDialog2";
import { BalesHistoryDialog3 } from "./baleshistory/components/BalesHistoryDialog3";
import { BalesHistoryDialog4 } from "./baleshistory/components/BalesHistoryDialog4";
import { BalesHistoryDialog5 } from "./baleshistory/components/BalesHistoryDialog5";
import { useBalesHistoryState, type EmbeddablePageProps } from "./useBalesHistoryState";
import { BalesHistorySection, BalesHistoryRemovalAuthFields } from "./BalesHistorySection";
import { EmptyState } from "@/components/ui/page-state";
import { BalesHistoryBulkActions } from "./BalesHistoryBulkActions";
import { BalesHistoryTable } from "./BalesHistoryTable";
import type { BaleRow } from "./baleshistory/useBalesHistoryModelTypes";
import { API } from "@/lib/api/endpoints";

function useSelectedInStockIds(rows: BaleRow[] | null, selected: Set<number>) {
  return useMemo(() => {
    if (!rows || selected.size === 0) return [];
    const inStock = new Set(rows.filter(({ bale }) => bale.status === "IN_STOCK").map(({ bale }) => bale.id));
    return Array.from(selected).filter((id) => inStock.has(id));
  }, [rows, selected]);
}

function BaleResults({
  isLoading,
  isEmpty,
  searchTerm,
  children,
}: {
  isLoading: boolean;
  isEmpty: boolean;
  searchTerm: string;
  children: ReactNode;
}) {
  if (isLoading) {
    return (
      <div role="status" aria-label="Loading bales">
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  if (isEmpty) {
    return (
      <EmptyState
        icon={Package}
        title="No bales found"
        description={searchTerm ? "Try a different search term" : undefined}
      />
    );
  }
  return children;
}

/** `embedded`: rendered as the Bales hub "History" tab, whose PageHeader already titles the page. */
export default function BalesHistory(props: EmbeddablePageProps) {
  const {
    AdminDialog,
    authError,
    balesData,
    bulkStatus,
    bulkUpdateNamesMutation,
    bulkUpdateStatus,
    canChangeExistingRecords,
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
    removalReason,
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
    setRemovalReason,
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
          title="Bales"
          subtitle="Stock history, status management and removal"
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
            setRemovalReason={setRemovalReason}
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
        {serverTotalPages > 1 && (
          <div className="bales-modern-pagination flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              Page {currentPage} of {serverTotalPages} &mdash; {serverTotal.toLocaleString()} bales total
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(currentPage - 1)}
                disabled={currentPage === 1}
              >
                <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" />
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(currentPage + 1)}
                disabled={currentPage >= serverTotalPages}
              >
                Next
                <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* ── Remove from Stock Dialog ── */}
      <Dialog open={removeDialogOpen} onOpenChange={setRemoveDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="h-5 w-5" />
              Supervisor Authorization Required
            </DialogTitle>
            <DialogDescription>
              Removing {selectedInStockIds.length} IN STOCK bale(s) requires supervisor credentials. This action will be
              logged.
            </DialogDescription>
          </DialogHeader>
          <BalesHistoryRemovalAuthFields
            authError={authError}
            removalReason={removalReason}
            setAuthError={setAuthError}
            setRemovalReason={setRemovalReason}
            setSupervisorPassword={setSupervisorPassword}
            setSupervisorUsername={setSupervisorUsername}
            supervisorPassword={supervisorPassword}
            supervisorUsername={supervisorUsername}
          />
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRemoveDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!supervisorUsername || !supervisorPassword || removeMutation.isPending}
              onClick={() => {
                removeMutation.mutate({
                  ids: selectedInStockIds,
                  supervisorUsername,
                  supervisorPassword,
                  reason: removalReason,
                });
              }}
              data-testid="button-confirm-remove"
            >
              {removeMutation.isPending ? "Removing..." : "Remove from Stock"}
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
          queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
          setWeightEditBale(null);
        }}
      />
    </div>
  );
}
