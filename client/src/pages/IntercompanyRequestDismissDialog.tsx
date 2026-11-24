// Extracted from ./IntercompanyRequests.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { type ICRequest } from "./IntercompanyRequestActions";

export function IntercompanyRequestDismissDialog({
  dismissDialogRequest,
  setDismissDialogRequest,
  dismissNote,
  setDismissNote,
  handleDismiss,
  dismissMutation,
}: {
  dismissDialogRequest: ICRequest | null;
  setDismissDialogRequest: Dispatch<SetStateAction<ICRequest | null>>;
  dismissNote: string;
  setDismissNote: Dispatch<SetStateAction<string>>;
  handleDismiss: () => void;
  dismissMutation: UseMutationResult<Response, ClientErrorLike, { id: number; note: string }, unknown>;
}) {
  return (
    <Dialog
      open={!!dismissDialogRequest}
      onOpenChange={(open) => {
        if (!open) setDismissDialogRequest(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Dismiss Request</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <p className="text-sm text-muted-foreground">
            This will mark the request as dismissed without posting a mirror voucher.
          </p>
          <div className="space-y-2">
            <Label htmlFor="dismiss-note">Note (optional)</Label>
            <Textarea
              id="dismiss-note"
              placeholder="Reason for dismissal…"
              value={dismissNote}
              onChange={(e) => setDismissNote(e.target.value)}
              data-testid="input-dismiss-note"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDismissDialogRequest(null)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={handleDismiss}
            disabled={dismissMutation.isPending}
            data-testid="button-confirm-dismiss"
          >
            {dismissMutation.isPending ? "Dismissing…" : "Dismiss"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
