import { ErrorText } from "@/components/error-help/ErrorText";
import type { DispatchList, LoadingOrder } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchTripEditor";
import type { UseQueryResult } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import FactoryLoadingDispatchOverview from "./FactoryLoadingDispatchOverview";
import FactoryLoadingDispatchDetail from "./FactoryLoadingDispatchDetail";
import { TripEditor, getError } from "./FactoryLoadingDispatchTripEditor";
import { useFactoryLoadingDispatchState } from "./useFactoryLoadingDispatchState";
import {
  FactoryLoadingDispatchDialogSection,
  FactoryLoadingDispatchPageHeaderSection,
} from "./FactoryLoadingDispatchPageHeaderSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export default function FactoryLoadingDispatch() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const state = useFactoryLoadingDispatchState();
  const {
    backToLoading,
    canCreate,
    canEdit,
    createMutation,
    createOpen,
    deleteMutation,
    deleteOpen,
    dispatchId,
    editMutation,
    editOpen,
    editTrip,
    orderId,
    orderQuery,
    refresh,
    selectedQuery,
    selectedTrip,
    setCreateOpen,
    setDeleteOpen,
    setEditOpen,
    setEditTrip,
    setNewTrip,
    newTrip,
    tripsQuery,
    validDispatch,
    validOrder,
    navigate,
  } = state;

  if (!validOrder || !validDispatch) {
    return <div className="p-6 text-sm text-destructive">{t("factory-loading.invalidLoadingOrderOr")}</div>;
  }

  return (
    <div
      className="flex h-full min-w-0 flex-col overflow-y-auto bg-slate-50/70 dark:bg-[hsl(var(--factory-hue)_56%_7%)]"
      data-testid="factory-loading-dispatch-page"
    >
      <div className="mx-auto w-full max-w-[1480px] space-y-5 p-3 pb-10 sm:p-5 lg:p-7">
        <FactoryLoadingDispatchPageHeaderSection
          backToLoading={backToLoading}
          canCreate={canCreate}
          dispatchId={dispatchId}
          navigate={navigate}
          orderId={orderId}
          orderQuery={orderQuery}
          refresh={refresh}
          setCreateOpen={setCreateOpen}
          setNewTrip={setNewTrip}
          tripsQuery={tripsQuery}
        />

        {(tripsQuery.isError || orderQuery.isError) && (
          <RetrySection tripsQuery={tripsQuery} orderQuery={orderQuery} refresh={refresh} />
        )}

        {dispatchId === null ? (
          <FactoryLoadingDispatchOverview state={state} />
        ) : (
          <div className="space-y-4">
            {selectedQuery.isPending && !selectedTrip && (
              <p className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> {t("factory-loading.loadingTripDetails")}
              </p>
            )}
            {selectedQuery.isError && (
              <ErrorText
                role="alert"
                className="rounded-xl border border-destructive-soft-border bg-destructive-soft p-4 text-sm text-destructive-soft-foreground"
              >
                {getError(selectedQuery.error)}
              </ErrorText>
            )}
            {selectedTrip && <FactoryLoadingDispatchDetail state={state} />}
          </div>
        )}
      </div>

      <FactoryLoadingDispatchDialogSection
        deleteMutation={deleteMutation}
        deleteOpen={deleteOpen}
        selectedTrip={selectedTrip}
        setDeleteOpen={setDeleteOpen}
      />
      <TripEditor
        open={createOpen}
        onOpenChange={(open) => {
          if (!createMutation.isPending) setCreateOpen(open);
        }}
        value={newTrip}
        onChange={setNewTrip}
        title={t("factory-loading.newDispatch")}
        submitLabel={t("factory-loading.createDispatch")}
        busy={createMutation.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (canCreate) createMutation.mutate(newTrip);
        }}
      />
      <TripEditor
        open={editOpen}
        onOpenChange={(open) => {
          if (!editMutation.isPending) setEditOpen(open);
        }}
        value={editTrip}
        onChange={setEditTrip}
        title={t("factory-loading.editDispatchDetails")}
        submitLabel={t("factory-loading.saveChanges")}
        busy={editMutation.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (canEdit && selectedTrip?.status === "OPEN") editMutation.mutate(editTrip);
        }}
      />
    </div>
  );
}

function RetrySection({
  tripsQuery,
  orderQuery,
  refresh,
}: {
  tripsQuery: UseQueryResult<DispatchList, Error>;
  orderQuery: UseQueryResult<LoadingOrder, Error>;
  refresh: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive-soft-border bg-destructive-soft p-3 text-sm text-destructive-soft-foreground">
      <span>{getError(tripsQuery.error ?? orderQuery.error)}</span>
      <Button size="sm" variant="outline" onClick={() => void refresh()}>
        {t("factory-loading.retry")}
      </Button>
    </div>
  );
}
