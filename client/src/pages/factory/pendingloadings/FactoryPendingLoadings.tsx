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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";

const DISMISS_BUTTON = {
  size: "icon",
  variant: "ghost",
  className: "text-warning-soft-foreground",
  get "aria-label"() {
    return factoryLoadingText("factory-loading.dismiss");
  },
} as const;

export default function FactoryPendingLoadings({ allowNewLoading = true }: { allowNewLoading?: boolean } = {}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const model = useFactoryPendingLoadingsState();

  const renderFactoryPendingLoadingsListPendingLoadings = () =>
    model.isLoading ? (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 w-full rounded-2xl" />
        ))}
      </div>
    ) : model.loadsError && model.loads.length === 0 ? (
      <ErrorState onAction={() => void model.refetchLoads()} actionLabel={t("factory-loading.tryAgain")} />
    ) : model.loads.length === 0 && model.undoItems.length === 0 ? (
      <NoPendingLoadsSection />
    ) : model.visibleLoads.length === 0 ? (
      <div className="rounded-2xl border border-dashed border-border bg-background/70 px-6 py-12 text-center">
        <Search className="mx-auto mb-3 h-9 w-9 text-muted-foreground/60" />
        <p className="font-semibold">{t("factory-loading.noMatchingPendingLoads")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t("factory-loading.tryADifferentCustomer")}</p>
        <Button
          variant="outline"
          className="mt-4 rounded-xl"
          onClick={() => {
            model.setCustomerFilter("all");
            model.setSearchTerm("");
            model.columnRules.clear();
          }}
        >
          {t("factory-loading.clearFilters")}
        </Button>
      </div>
    ) : (
      <FactoryPendingLoadingsListPendingLoadings
        collapsedCustomers={model.collapsedCustomers}
        groups={model.groups}
        renderLoadCard={model.renderLoadCard}
        toggleCustomer={model.toggleCustomer}
      />
    );
  return (
    <div className="flex h-full flex-col gap-4 bg-background px-3 py-4 sm:px-5">
      {/* Undo banners */}
      {model.undoItems.length > 0 && (
        <div className="space-y-2">
          {model.undoItems.map((item) => {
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
                    {tNode("factory-loading.loadingDeleted", {
                      id: item.load.id,
                      customerName: item.load.customerName,
                    })}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-warning text-warning-soft-foreground"
                    onClick={() => model.handleUndo(item)}
                    disabled={model.restoreMutation.isPending}
                    data-testid={`button-undo-${item.load.id}`}
                  >
                    <Undo2 className="h-3.5 w-3.5 me-1.5" />
                    {t("factory-loading.undo")}
                  </Button>
                  <Button
                    {...DISMISS_BUTTON}
                    onClick={() => model.dismissUndo(item)}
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

      {allowNewLoading && model.canStartLoading && (
        <div className="flex justify-end">
          <Button
            className="w-full rounded-xl sm:w-auto"
            onClick={() => model.navigate("/factory/sales/loading/new")}
            data-testid="button-start-new"
          >
            <Plus className="me-2 h-4 w-4" />
            {t("factory-loading.createNewLoading")}
          </Button>
        </div>
      )}

      <FactoryPendingLoadingsSummary
        loads={model.loads}
        totalBales={model.totalBales}
        totalKg={model.totalKg}
        customerCount={model.customerCount}
        isLoading={model.isLoading}
      />

      <FactoryPendingLoadingsToolbar
        searchTerm={model.searchTerm}
        setSearchTerm={model.setSearchTerm}
        sortOrder={model.sortOrder}
        setSortOrder={model.setSortOrder}
        customerFilter={model.customerFilter}
        setCustomerFilter={model.setCustomerFilter}
        customerNames={model.customerNames}
        queryClient={model.queryClient}
        groups={model.exportGroups}
        formatDate={model.formatDate}
      />
      {!model.isLoading && !model.loadsError && !model.listComplete && (
        <p role="status" className="text-sm text-warning-soft-foreground">
          {t("factory-loading.theCompleteLoadingList")}
        </p>
      )}
      {!model.isLoading && !model.loadsError && model.columnRules.controls}
      {renderFactoryPendingLoadingsListPendingLoadings()}

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={!!model.deleteTarget}
        onOpenChange={(open) => {
          if (!open) model.setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("factory-loading.deletePendingLoading")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tNode("factory-loading.thisWillDeleteLoading", {
                id: model.deleteTarget?.id,
                customerName: <strong>{model.deleteTarget?.customerName}</strong>,
                totalQtyBales: model.deleteTarget?.totalQtyBales,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {renderCancelDeleteButton(model.handleConfirmDelete)}
        </AlertDialogContent>
      </AlertDialog>

      {/* Link Proforma Dialog */}
      <FactoryPendingLoadingsDialogSection
        closeLinkDialog={model.closeLinkDialog}
        formatDisplayDate={model.formatDisplayDate}
        handleConfirmLink={model.handleConfirmLink}
        linkProformaMutation={model.linkProformaMutation}
        linkTarget={model.linkTarget}
        proformas={model.proformas}
        proformasLoading={model.proformasLoading}
        selectedProformaId={model.selectedProformaId}
        setSelectedProformaId={model.setSelectedProformaId}
      />
    </div>
  );
}

function NoPendingLoadsSection() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div
      className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-background/70 py-16 text-center text-muted-foreground"
      data-testid="text-no-loads"
    >
      <Truck className="mb-4 h-14 w-14 opacity-30" />
      <p className="text-lg font-semibold">{t("factory-loading.noPendingLoads")}</p>
      <p className="mt-1 max-w-md text-sm">{t("factory-loading.allContainerLoadingsAre")}</p>
    </div>
  );
}

function renderCancelDeleteButton(handleConfirmDelete: () => void) {
  return (
    <AlertDialogFooter>
      <AlertDialogCancel data-testid="button-cancel-delete">
        <FactoryLoadingMessage k="factory-loading.cancel" />
      </AlertDialogCancel>
      <AlertDialogAction
        onClick={handleConfirmDelete}
        className="bg-destructive text-destructive-foreground"
        data-testid="button-confirm-delete"
      >
        <FactoryLoadingMessage k="factory-loading.deleteReturnToStock" />
      </AlertDialogAction>
    </AlertDialogFooter>
  );
}
