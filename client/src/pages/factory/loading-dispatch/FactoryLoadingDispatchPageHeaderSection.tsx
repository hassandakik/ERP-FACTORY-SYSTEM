// Extracted from ./FactoryLoadingDispatch.tsx to keep that module under the source-size cap.
import { FileSearch, FileSpreadsheet, Loader2, Plus, RefreshCw, Truck } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { blankForm, tripPath } from "./FactoryLoadingDispatchTripEditor";
import { useFactoryLoadingDispatchState } from "./useFactoryLoadingDispatchState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export function FactoryLoadingDispatchPageHeaderSection({
  backToLoading,
  canCreate,
  dispatchId,
  navigate,
  orderId,
  orderQuery,
  refresh,
  setCreateOpen,
  setNewTrip,
  tripsQuery,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchState>,
  | "backToLoading"
  | "canCreate"
  | "dispatchId"
  | "navigate"
  | "orderId"
  | "orderQuery"
  | "refresh"
  | "setCreateOpen"
  | "setNewTrip"
  | "tripsQuery"
>) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <PageHeader
      title={t("factory-loading.dispatchManagement")}
      icon={<Truck className="h-5 w-5" />}
      subtitle={
        dispatchId === null ? t("factory-loading.scanTripsReviewCharges") : t("factory-loading.scanBalesReviewThis")
      }
      onBack={dispatchId === null ? backToLoading : () => navigate(tripPath(orderId))}
      backButtonTestId={dispatchId === null ? "button-return-to-loading" : "button-dispatch-back"}
      meta={
        <>
          <Badge variant="secondary">{tNode("factory-loading.loading", { orderId })}</Badge>
          {orderQuery.data?.containerNumber && <Badge variant="outline">{orderQuery.data.containerNumber}</Badge>}
        </>
      }
    >
      {dispatchId === null && (
        <>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              navigate(
                "/factory/sales/loading/dispatch/" + orderId + (dispatchId !== null ? "/" + dispatchId : "") + "/report"
              )
            }
            data-testid="button-dispatch-reports"
          >
            <FileSpreadsheet className="me-1.5 h-4 w-4" /> {t("factory-loading.report")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate("/factory/sales/loading/dispatch/" + orderId + "/compare")}
            data-testid="button-compare-all-dispatches"
          >
            <FileSearch className="me-1.5 h-4 w-4" /> {t("factory-loading.compare")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void refresh()}
            disabled={tripsQuery.isFetching || orderQuery.isFetching}
            data-testid="button-refresh-dispatch"
            aria-label={t("factory-loading.refreshDispatches")}
            title={t("factory-loading.refreshDispatches")}
          >
            <RefreshCw className="h-4 w-4" /> <span className="sr-only">{t("factory-loading.refresh")}</span>
          </Button>
          {canCreate && (
            <Button
              size="sm"
              onClick={() => {
                setNewTrip(blankForm);
                setCreateOpen(true);
              }}
              data-testid="button-new-dispatch"
            >
              <Plus className="me-1.5 h-4 w-4" /> {t("factory-loading.newDispatch2")}
            </Button>
          )}
        </>
      )}
    </PageHeader>
  );
}

export function FactoryLoadingDispatchDialogSection({
  deleteMutation,
  deleteOpen,
  selectedTrip,
  setDeleteOpen,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchState>,
  "deleteMutation" | "deleteOpen" | "selectedTrip" | "setDeleteOpen"
>) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Dialog
      open={deleteOpen}
      onOpenChange={(open) => {
        if (!deleteMutation.isPending) setDeleteOpen(open);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {tNode("factory-loading.deleteDispatch2", { dispatchNumber: selectedTrip?.dispatchNumber })}
          </DialogTitle>
          <DialogDescription>{t("factory-loading.removeThisOpenDispatch")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={deleteMutation.isPending} onClick={() => setDeleteOpen(false)}>
            {t("factory-loading.cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={deleteMutation.isPending || !selectedTrip}
            onClick={() => deleteMutation.mutate("Dispatch deletion confirmed by the operator")}
            data-testid="button-confirm-delete-dispatch"
          >
            {deleteMutation.isPending && <Loader2 className="me-1.5 h-4 w-4 animate-spin" />}
            {t("factory-loading.deleteDispatch3")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
