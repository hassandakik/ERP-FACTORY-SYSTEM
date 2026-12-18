import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./OffloadDetail.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { PauseCircle, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { formatNumber, type OffloadDetailData } from "./OffloadDetailChargeRow";
import type { UseMutationResult } from "@tanstack/react-query";

export function OffloadDetailSuspendToggle({
  offload,
  toggleOptionalMutation,
}: {
  offload: OffloadDetailData;
  toggleOptionalMutation: UseMutationResult<Response, ClientErrorLike, void, unknown>;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant={offload.optional ? "default" : "outline"}
          className="gap-2"
          data-testid="button-toggle-optional"
          disabled={toggleOptionalMutation.isPending}
        >
          {offload.optional ? (
            <>
              <PlayCircle className="w-4 h-4" /> Restore Offload
            </>
          ) : (
            <>
              <PauseCircle className="w-4 h-4" /> Suspend Offload
            </>
          )}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{offload.optional ? "Restore Offload?" : "Suspend Offload?"}</AlertDialogTitle>
          <AlertDialogDescription>
            {offload.optional
              ? `This will re-add all ${formatNumber(Number(offload.totalBales))} bales back into stock at the original rates, and make all related vouchers (duties, transport, office, transfer, additional charges) active again.`
              : `This will remove all ${formatNumber(Number(offload.totalBales))} bales from stock and mark all related vouchers (duties, transport, office, transfer, additional charges) as optional so they are excluded from financial calculations. You can restore it at any time.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{uiLabel("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => toggleOptionalMutation.mutate()}
            className={offload.optional ? "" : "bg-destructive text-destructive-foreground hover:bg-destructive/90"}
          >
            {offload.optional ? "Restore" : "Suspend"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
