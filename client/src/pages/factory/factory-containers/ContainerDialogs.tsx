import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useAdminOverride } from "@/hooks/use-admin-override";
import type { BulkDeleteDialogProps, ReverseOffloadDialogProps } from "./SingleDeleteDialog";
import { API } from "@/lib/api/endpoints";
export { SingleDeleteDialog } from "./SingleDeleteDialog";

// ── Bulk Delete Dialog ────────────────────────────────────────────────────────

export function BulkDeleteDialog({ open, selectedIds, onClose, onDeleted }: BulkDeleteDialogProps) {
  const { toast } = useToast();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();

  const bulkDeleteMutation = useMutation({
    mutationFn: async (ids: number[]) => {
      const res = await factoryApiRequest("POST", "/api/factory/containers/bulk-delete", { ids });
      return res.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.containers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      onDeleted();
      onClose();
      toast({
        title: "Deleted",
        description: `${data.deleted} container${data.deleted !== 1 ? "s" : ""} and all linked data removed successfully.`,
      });
    },
    onError: (err: Error) => {
      if ((err as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Delete Failed", description: err.message, variant: "destructive" });
    },
  });

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) onClose();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Delete {selectedIds.size} Container{selectedIds.size !== 1 ? "s" : ""}?
            </DialogTitle>
            <DialogDescription>
              This action is <strong>permanent and cannot be undone</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2 space-y-2 text-sm text-muted-foreground">
            <p>For each selected container, all of the following will be permanently removed:</p>
            <ul className="list-disc ps-5 space-y-1">
              <li>Daybook / journal entries</li>
              <li>Vouchers and accounting entries</li>
              <li>FX allocation records</li>
              <li>Mix batch source links</li>
              <li>Offload charges (additional and pre-registered)</li>
              <li>Commission records</li>
              <li>Raw stock entries</li>
            </ul>
            <p className="text-destructive font-medium pt-1">Tip: Export All first if you need a backup.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={bulkDeleteMutation.isPending}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={bulkDeleteMutation.isPending}
              onClick={() =>
                wrapAdminAction(() => bulkDeleteMutation.mutate(Array.from(selectedIds)), "Bulk Delete Containers")
              }
              data-testid="button-confirm-bulk-delete"
            >
              {bulkDeleteMutation.isPending
                ? "Deleting..."
                : `Delete ${selectedIds.size} Container${selectedIds.size !== 1 ? "s" : ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}

// ── Reverse Offload Dialog ────────────────────────────────────────────────────

export function ReverseOffloadDialog({ container, onClose }: ReverseOffloadDialogProps) {
  const { toast } = useToast();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();

  const reverseOffloadMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await factoryApiRequest("POST", `/api/factory/containers/${id}/reverse-offload`, {});
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.containers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      onClose();
      toast({
        title: "Offload Reversed",
        description:
          "Container is back to its previous status. Raw stock, accounting vouchers, and daybook entries have all been removed.",
      });
    },
    onError: (err: Error) => {
      if ((err as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Reversal failed", description: err.message, variant: "destructive" });
    },
  });

  return (
    <>
      <Dialog
        open={!!container}
        onOpenChange={(v) => {
          if (!v) onClose();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reverse Offload</DialogTitle>
            <DialogDescription>
              This will permanently undo the offload for container <strong>{container?.containerNumber}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2 space-y-2 text-sm text-muted-foreground">
            <p>The following offload data will be permanently removed:</p>
            <ul className="list-disc ps-5 space-y-1">
              <li>Raw stock entry from Raw Production</li>
              <li>Commission record and daybook entry</li>
              <li>Freight, other charges, and additional charge entries (fields cleared to zero)</li>
              <li>Duty amount and status (reset to NONE)</li>
              <li>Mix-batch source allocations linked to this container</li>
              <li>All accounting journal vouchers (freight, other charges, commission)</li>
              <li>All related daybook entries (OFFLOAD_RAW_STOCK, FREIGHT, OTHER_CHARGE, DUTY, COMMISSION)</li>
            </ul>
            <p className="text-foreground font-medium pt-1">
              The container returns to its previous status. Commission, supplier import voucher, and any payments made
              are <em>not</em> removed.
            </p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={onClose} data-testid="button-cancel-reverse-offload">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() =>
                wrapAdminAction(() => container && reverseOffloadMutation.mutate(container.id), "Reverse Offload")
              }
              disabled={reverseOffloadMutation.isPending}
              data-testid="button-confirm-reverse-offload"
            >
              <RotateCcw className="h-4 w-4 me-2" />
              {reverseOffloadMutation.isPending ? "Reversing..." : "Reverse Offload"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}
