// Extracted from ./BatchDetail.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useBatchDetailState } from "./useBatchDetailState";

export function BatchDetailEditDialog({
  editOpen,
  setEditOpen,
  editName,
  setEditName,
  batch,
  editNotes,
  setEditNotes,
  editMutation,
}: {
  editOpen: boolean;
  setEditOpen: Dispatch<SetStateAction<boolean>>;
  editName: string;
  setEditName: Dispatch<SetStateAction<string>>;
  batch: NonNullable<ReturnType<typeof useBatchDetailState>["batch"]>;
  editNotes: string;
  setEditNotes: Dispatch<SetStateAction<string>>;
  editMutation: ReturnType<typeof useBatchDetailState>["editMutation"];
}) {
  return (
    <Dialog open={editOpen} onOpenChange={setEditOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Batch</DialogTitle>
          <DialogDescription>
            Update the name or notes for this batch. Sources and weights cannot be changed after creation.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Batch Name</Label>
            <Input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder={batch.batchCode}
              data-testid="input-edit-batch-name"
            />
            <p className="text-xs text-muted-foreground">Leave blank to use the auto-generated batch code.</p>
          </div>
          <div className="space-y-2">
            <Label>Notes</Label>
            <Textarea
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              placeholder="Optional notes..."
              rows={3}
              data-testid="input-edit-batch-notes"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditOpen(false)} data-testid="button-cancel-edit">
              Cancel
            </Button>
            <Button
              onClick={() => editMutation.mutate()}
              disabled={editMutation.isPending}
              data-testid="button-save-edit"
            >
              {editMutation.isPending ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
