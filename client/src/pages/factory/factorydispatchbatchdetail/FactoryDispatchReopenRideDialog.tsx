// Extracted from ./useFactoryDispatchBatchDetailState.tsx; uses a single explicit confirmation.
import type { Dispatch, SetStateAction } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";

import { useFactoryDispatchBatchDetailState } from "./FactoryDispatchBatchDetailStateAndAddRideDialog";

export function FactoryDispatchReopenRideDialog({
  reopenRideId,
  setReopenRideId,
  reopenRideMutation,
}: {
  reopenRideId: number | null;
  setReopenRideId: Dispatch<SetStateAction<number | null>>;
  reopenRideMutation: ReturnType<typeof useFactoryDispatchBatchDetailState>["reopenRideMutation"];
}) {
  return (
    <ConfirmDialog
      open={!!reopenRideId}
      onOpenChange={(open) => {
        if (!open && !reopenRideMutation.isPending) setReopenRideId(null);
      }}
      title="Reopen Truck Ride"
      description="Admin action. The dispatched ride will reopen for editing."
      onConfirm={async () => {
        if (reopenRideId)
          await reopenRideMutation.mutateAsync({
            rideId: reopenRideId,
            reason: "Truck ride reopening confirmed by the administrator",
          });
      }}
      loading={reopenRideMutation.isPending}
      confirmDisabled={!reopenRideId}
      confirmText="Reopen Ride"
      confirmButtonTestId="button-confirm-reopen-ride"
    />
  );
}
