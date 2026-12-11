// Extracted from ./FactoryWorkerDetailView.tsx
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type { useFactoryWorkerDetailModel } from "./useFactoryWorkerDetailModel";

export interface FactoryWorkerDetailModelProps {
  model: ReturnType<typeof useFactoryWorkerDetailModel>;
}

export function FactoryWorkerDeleteDocumentDialog({ model }: { model: FactoryWorkerDetailModelProps["model"] }) {
  return (
    <Dialog
      open={model.pendingDeleteDocId !== null}
      onOpenChange={(open) => {
        if (!open) model.setPendingDeleteDocId(null);
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Delete Document?</DialogTitle>
          <DialogDescription>
            This will permanently remove the uploaded document. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => model.setPendingDeleteDocId(null)}
            disabled={model.deleteDocMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={model.deleteDocMutation.isPending}
            onClick={() =>
              model.wrapAdminAction(() => {
                if (model.pendingDeleteDocId !== null) {
                  model.deleteDocMutation.mutate(model.pendingDeleteDocId);
                  model.setPendingDeleteDocId(null);
                }
              }, "Delete Document")
            }
            data-testid="button-confirm-delete-doc"
          >
            {model.deleteDocMutation.isPending ? "Deleting..." : "Delete Document"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
