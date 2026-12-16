import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Trash2, X, Undo2, Truck, Search } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { UNDO_TIMEOUT_MS } from "./FactoryPendingLoadingsTypes";
import { useFactoryPendingLoadingsState } from "./useFactoryPendingLoadingsState";
import {
  FactoryPendingLoadingsDialogSection,
  FactoryPendingLoadingsListPendingLoadings,
} from "./FactoryPendingLoadingsDialogSection";
import { ErrorState } from "@/components/ui/page-state";
import { FactoryPendingLoadingsSummary } from "./FactoryPendingLoadingsSummary";
import { FactoryPendingLoadingsToolbar } from "./FactoryPendingLoadingsToolbar";

const DISMISS_BUTTON = {
  size: "icon",
  variant: "ghost",
  className: "text-warning-soft-foreground",
  "aria-label": "Dismiss",
} as const;

export default function FactoryPendingLoadings({ allowNewLoading = true }: { allowNewLoading?: boolean } = {}) {
  const {
    refetchLoads,
    loadsError,
    listComplete,
    columnRules,
    exportGroups,
    canStartLoading,
    closeLinkDialog,
    collapsedCustomers,
    customerCount,
    customerFilter,
    customerNames,
    deleteTarget,
    dismissUndo,
    formatDate,
    formatDisplayDate,
    groups,
    handleConfirmDelete,
    handleConfirmLink,
    handleUndo,
    isLoading,
    linkProformaMutation,
    linkTarget,
    loads,
    navigate,
    proformas,
    proformasLoading,
    queryClient,
    renderLoadCard,
    restoreMutation,
    searchTerm,
    selectedProformaId,
    setCustomerFilter,
    setDeleteTarget,
    setSearchTerm,
    setSelectedProformaId,
    setSortOrder,
    sortOrder,
    toggleCustomer,
    totalBales,
    totalKg,
    undoItems,
    visibleLoads,
  } = useFactoryPendingLoadingsState();

  return (
    <div className="flex h-full flex-col gap-4 bg-background px-3 py-4 sm:px-5">
      {/* Undo banners */}
      {undoItems.length > 0 && (
        <div className="space-y-2">
          {undoItems.map((item) => {
            const elapsed = Date.now() - item.cancelledAt;
            const remaining = Math.max(0, UNDO_TIMEOUT_MS - elapsed);
            const pct = (remaining / UNDO_TIMEOUT_MS) * 100;
            return (
              <div
                key={item.load.id}
                className="relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-xl border border-warning-soft-border bg-warning-soft px-4 py-3"
                data-testid={`banner-undo-${item.load.id}`}
              >
                {/* Countdown bar */}
                <div
                  className="absolute bottom-0 start-0 h-0.5 bg-amber-400 transition-none"
                  style={{ width: `${pct}%` }}
                />
                <div className="flex items-center gap-2 min-w-0">
                  <Trash2 className="h-4 w-4 text-warning-soft-foreground shrink-0" />
                  <span className="text-sm font-medium text-warning-soft-foreground truncate">
                    Loading #{item.load.id} ({item.load.customerName}) deleted
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-warning text-warning-soft-foreground"
                    onClick={() => handleUndo(item)}
                    disabled={restoreMutation.isPending}
                    data-testid={`button-undo-${item.load.id}`}
                  >
                    <Undo2 className="h-3.5 w-3.5 me-1.5" />
                    Undo
                  </Button>
                  <Button
                    {...DISMISS_BUTTON}
                    onClick={() => dismissUndo(item)}
                    data-testid={`button-dismiss-undo-${item.load.id}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {allowNewLoading && canStartLoading && (
        <div className="flex justify-end">
          <Button
            className="w-full rounded-xl sm:w-auto"
            onClick={() => navigate("/factory/sales/loading/new")}
            data-testid="button-start-new"
          >
            <Plus className="me-2 h-4 w-4" />
            Create New Loading
          </Button>
        </div>
      )}

      <FactoryPendingLoadingsSummary
        loads={loads}
        totalBales={totalBales}
        totalKg={totalKg}
        customerCount={customerCount}
        isLoading={isLoading}
      />

      <FactoryPendingLoadingsToolbar
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        sortOrder={sortOrder}
        setSortOrder={setSortOrder}
        customerFilter={customerFilter}
        setCustomerFilter={setCustomerFilter}
        customerNames={customerNames}
        queryClient={queryClient}
        groups={exportGroups}
        formatDate={formatDate}
      />

      {!isLoading && !loadsError && !listComplete && <p role="status" className="text-sm text-warning-soft-foreground">The complete loading list could not be confirmed. Totals cover loaded orders only; column filters are disabled.</p>}
      {!isLoading && !loadsError && columnRules.controls}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
      ) : loadsError && loads.length === 0 ? (
        <ErrorState onAction={() => void refetchLoads()} actionLabel="Try again" />
      ) : loads.length === 0 && undoItems.length === 0 ? (
        <div
          className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-background/70 py-16 text-center text-muted-foreground"
          data-testid="text-no-loads"
        >
          <Truck className="mb-4 h-14 w-14 opacity-30" />
          <p className="text-lg font-semibold">No pending loads</p>
          <p className="mt-1 max-w-md text-sm">All container loadings are either complete or not yet started.</p>
        </div>
      ) : visibleLoads.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-background/70 px-6 py-12 text-center">
          <Search className="mx-auto mb-3 h-9 w-9 text-muted-foreground/60" />
          <p className="font-semibold">No matching pending loads</p>
          <p className="mt-1 text-sm text-muted-foreground">Try a different customer or search term.</p>
          <Button
            variant="outline"
            className="mt-4 rounded-xl"
            onClick={() => {
              setCustomerFilter("all");
              setSearchTerm("");
              columnRules.clear();
            }}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <FactoryPendingLoadingsListPendingLoadings
          collapsedCustomers={collapsedCustomers}
          groups={groups}
          renderLoadCard={renderLoadCard}
          toggleCustomer={toggleCustomer}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete pending loading?</AlertDialogTitle>
            <AlertDialogDescription>
              This will delete Loading #{deleteTarget?.id} for <strong>{deleteTarget?.customerName}</strong> and return
              all {deleteTarget?.totalQtyBales} scanned bales back to stock.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {renderCancelDeleteButton(handleConfirmDelete)}
        </AlertDialogContent>
      </AlertDialog>

      {/* Link Proforma Dialog */}
      <FactoryPendingLoadingsDialogSection
        closeLinkDialog={closeLinkDialog}
        formatDisplayDate={formatDisplayDate}
        handleConfirmLink={handleConfirmLink}
        linkProformaMutation={linkProformaMutation}
        linkTarget={linkTarget}
        proformas={proformas}
        proformasLoading={proformasLoading}
        selectedProformaId={selectedProformaId}
        setSelectedProformaId={setSelectedProformaId}
      />
    </div>
  );
}

function renderCancelDeleteButton(handleConfirmDelete: () => void) {
  return (
    <AlertDialogFooter>
      <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
      <AlertDialogAction
        onClick={handleConfirmDelete}
        className="bg-destructive text-destructive-foreground"
        data-testid="button-confirm-delete"
      >
        Delete & Return to Stock
      </AlertDialogAction>
    </AlertDialogFooter>
  );
}
