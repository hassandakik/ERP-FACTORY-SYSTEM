// Extracted from ./useFactoryDispatchBatchDetailState.tsx; uses a single explicit confirmation.
import type { Dispatch, SetStateAction } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";

import { useFactoryDispatchBatchDetailState } from "./FactoryDispatchBatchDetailStateAndAddRideDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export function FactoryDispatchReopenRideDialog({
  reopenRideId,
  setReopenRideId,
  reopenRideMutation,
}: {
  reopenRideId: number | null;
  setReopenRideId: Dispatch<SetStateAction<number | null>>;
  reopenRideMutation: ReturnType<typeof useFactoryDispatchBatchDetailState>["reopenRideMutation"];
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <ConfirmDialog
      open={!!reopenRideId}
      onOpenChange={(open) => {
        if (!open && !reopenRideMutation.isPending) setReopenRideId(null);
      }}
      title={t("factory-loading.reopenTruckRide")}
      description={t("factory-loading.adminActionTheDispatched")}
      onConfirm={async () => {
        if (reopenRideId)
          await reopenRideMutation.mutateAsync({
            rideId: reopenRideId,
            reason: "Truck ride reopening confirmed by the administrator",
          });
      }}
      loading={reopenRideMutation.isPending}
      confirmDisabled={!reopenRideId}
      confirmText={t("factory-loading.reopenRide")}
      confirmButtonTestId="button-confirm-reopen-ride"
    />
  );
}
