// Extracted from ./useFactoryDispatchBatchDetailState.tsx
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useFactoryDispatchBatchDetailState } from "./FactoryDispatchBatchDetailDialogSectionSection1";

export function FactoryDispatchBatchDetailDialogSection2Section1({
  reopenRideId,
  setReopenRideId,
  setReopenReason,
  reopenReason,
  reopenRideMutation,
}: {
  reopenRideId: number | null;
  setReopenRideId: Dispatch<SetStateAction<number | null>>;
  setReopenReason: Dispatch<SetStateAction<string>>;
  reopenReason: string;
  reopenRideMutation: Pick<
    ReturnType<typeof useFactoryDispatchBatchDetailState>,
    "reopenReason" | "reopenRideId" | "reopenRideMutation" | "setReopenReason" | "setReopenRideId"
  >["reopenRideMutation"];
}) {
  return (
    <Dialog
      open={!!reopenRideId}
      onOpenChange={(o) => {
        if (!o) {
          setReopenRideId(null);
          setReopenReason("");
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reopen Truck Ride</DialogTitle>
          <DialogDescription>Admin action. Provide a reason to reopen this dispatched ride.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label>
            Reason <span className="text-destructive">*</span>
          </Label>
          <Textarea
            rows={3}
            placeholder="Reason for reopening..."
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
            data-testid="textarea-reopen-reason"
          />
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setReopenRideId(null);
              setReopenReason("");
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={() => reopenRideId && reopenRideMutation.mutate({ rideId: reopenRideId, reason: reopenReason })}
            disabled={!reopenReason.trim() || reopenRideMutation.isPending}
            data-testid="button-confirm-reopen-ride"
          >
            {reopenRideMutation.isPending ? "Reopening..." : "Reopen Ride"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
