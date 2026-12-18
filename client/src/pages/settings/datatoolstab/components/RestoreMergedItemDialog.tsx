// Extracted from ./MergeHistoryCard.tsx
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Loader2, AlertTriangle } from "lucide-react";
import type { MergeLogEntry } from "../types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { voidAsync } from "@/lib/voidAsync";

export function RestoreMergedItemDialog({
  historicalRestoreTarget,
  setHistoricalRestoreTarget,
  isHistoricalRestoring,
  handleHistoricalRestore,
}: {
  historicalRestoreTarget: MergeLogEntry | null;
  setHistoricalRestoreTarget: Dispatch<SetStateAction<MergeLogEntry | null>>;
  isHistoricalRestoring: boolean;
  handleHistoricalRestore: () => Promise<void>;
}) {
  return (
    <AlertDialog
      open={!!historicalRestoreTarget}
      onOpenChange={(open) => {
        if (!open) setHistoricalRestoreTarget(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Restore this item?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3">
              <p>
                This will restore <strong>{historicalRestoreTarget?.mergedItemName}</strong> (
                {historicalRestoreTarget?.mergedItemCode}) as a separate active item.
              </p>
              <p className="text-sm">
                The item will reappear in your stock list with its original name and code. Its code alias (which was
                redirecting scans to <strong>{historicalRestoreTarget?.keptItemName}</strong>) will be removed.
              </p>
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  Because this merge happened before history tracking was added, inventory quantities{" "}
                  <strong>cannot be restored automatically</strong>. The item will come back with zero stock. You will
                  need to manually adjust quantities between <strong>{historicalRestoreTarget?.mergedItemName}</strong>{" "}
                  and <strong>{historicalRestoreTarget?.keptItemName}</strong>.
                </AlertDescription>
              </Alert>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isHistoricalRestoring} data-testid="button-hist-restore-cancel">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={voidAsync(handleHistoricalRestore)}
            disabled={isHistoricalRestoring}
            data-testid="button-hist-restore-confirm"
          >
            {isHistoricalRestoring ? (
              <>
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
                Restoring…
              </>
            ) : (
              "Yes, restore it"
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
