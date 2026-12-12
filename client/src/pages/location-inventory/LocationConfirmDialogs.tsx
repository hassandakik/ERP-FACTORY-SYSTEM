import { releaseDebtEnglish } from "@/i18n/finalCloseoutTranslations";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Loader2 } from "lucide-react";
import type { ConfirmDialogProps } from "./useLocationConfirmDialogs";

export function DeleteLocationDialog({
  open,
  onOpenChange,
  busy,
  onConfirm,
  locationName,
}: ConfirmDialogProps & { locationName: string | undefined }) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete Location</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete <strong>{locationName}</strong>? This will also delete all associated
            inventory records. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
            disabled={busy}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="button-confirm-delete-location"
          >
            {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null}
            Delete Location
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ArchiveGroupDialog({
  open,
  onOpenChange,
  busy,
  onConfirm,
  locationName,
  groupName,
}: ConfirmDialogProps & { locationName: string | undefined; groupName: string | undefined }) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{releaseDebtEnglish("Archive Stock Group")}</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to archive the group <strong>{groupName}</strong> from{" "}
            <strong>{locationName}</strong>? This will remove all items in this group from this godown. You can restore
            them later from the Orphaned Records page.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
            disabled={busy}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="button-confirm-archive-group"
          >
            {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null}
            Archive Group
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
