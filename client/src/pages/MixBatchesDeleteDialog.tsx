// Extracted from ./MixBatches.tsx
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { formatNumber } from "@/lib/formatNumber";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useMixBatchesState } from "./useMixBatchesState";

export function MixBatchesDeleteDialog({
  deleteId,
  setDeleteId,
  deleteBatch,
  deleteMutation,
}: {
  deleteId: number | null;
  setDeleteId: Dispatch<SetStateAction<number | null>>;
  deleteBatch: ReturnType<typeof useMixBatchesState>["deleteBatch"];
  deleteMutation: ReturnType<typeof useMixBatchesState>["deleteMutation"];
}) {
  return (
    <Dialog
      open={deleteId !== null}
      onOpenChange={(open) => {
        if (!open) setDeleteId(null);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Delete Batch</DialogTitle>
          <DialogDescription>
            This will permanently delete the batch and unlink any bales associated with it. The bales themselves are not
            deleted — they will simply become unlinked and available to reassign.
          </DialogDescription>
        </DialogHeader>
        {deleteBatch && (
          <div className="p-3 rounded-md bg-muted text-sm space-y-1">
            <p>
              <span className="text-muted-foreground">Batch:</span>{" "}
              <span className="font-medium">{deleteBatch.name || deleteBatch.batchCode}</span>
            </p>
            <p>
              <span className="text-muted-foreground">Total weight:</span>{" "}
              <span className="font-mono">{formatNumber(parseFloat(deleteBatch.totalWeightKg || "0"))} kg</span>
            </p>
            <p>
              <span className="text-muted-foreground">Status:</span>{" "}
              <span className="font-medium">{deleteBatch.status}</span>
            </p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleteId(null)} data-testid="button-cancel-delete">
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => deleteMutation.mutate()}
            disabled={deleteMutation.isPending}
            data-testid="button-confirm-delete"
          >
            {deleteMutation.isPending ? "Deleting..." : "Delete Batch"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
