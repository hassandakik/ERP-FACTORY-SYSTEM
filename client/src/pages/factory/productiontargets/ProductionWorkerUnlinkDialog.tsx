import { ErrorText } from "@/components/error-help/ErrorText";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NumericInput } from "@/components/ui/numeric-input";
import { isValidBaleTarget } from "@shared/factoryProductionTargetSplit";
import { Button } from "@/components/ui/button";
import type {
  ProductionWorkerLinkControlProps,
  useProductionWorkerLinkControlState,
} from "./useProductionWorkerLinkControlState";

type UnlinkState = Pick<
  ReturnType<typeof useProductionWorkerLinkControlState>,
  | "tr"
  | "unlinkOpen"
  | "setUnlinkOpen"
  | "unlinkTarget"
  | "unlinkDraft"
  | "setUnlinkDraft"
  | "unlinkMembers"
  | "allocatedTotal"
  | "validSplit"
  | "fillEvenSplit"
  | "unlinkMutation"
  | "busy"
>;

/** Splits a linked group's shared target between its workers before unlinking them. */
export function ProductionWorkerUnlinkDialog({
  row,
  state,
}: {
  row: ProductionWorkerLinkControlProps["row"];
  state: UnlinkState;
}) {
  const {
    tr,
    unlinkOpen,
    setUnlinkOpen,
    unlinkTarget,
    unlinkDraft,
    setUnlinkDraft,
    unlinkMembers,
    allocatedTotal,
    validSplit,
    fillEvenSplit,
    unlinkMutation,
    busy,
  } = state;
  return (
    <Dialog open={unlinkOpen} onOpenChange={(open) => !busy && setUnlinkOpen(open)}>
      <DialogContent className="max-w-md" data-testid={`dialog-unlink-target-${row.personId}`}>
        <DialogHeader>
          <DialogTitle>{tr("unlinkSplitTitle")}</DialogTitle>
          <DialogDescription>{tr("unlinkSplitDescription")}</DialogDescription>
        </DialogHeader>
        {unlinkTarget === null ? (
          <p className="text-sm text-muted-foreground">{tr("unlinkSplitNoTarget")}</p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold tabular-nums">
                {tr("totalTarget")}: {unlinkTarget}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || !isValidBaleTarget(unlinkTarget)}
                onClick={() => fillEvenSplit(unlinkTarget)}
                data-testid={`button-even-split-${row.personId}`}
              >
                {tr("unlinkSplitAuto")}
              </Button>
            </div>
            {unlinkMembers.map((member) => (
              <div key={member.workerId} className="flex items-center gap-3">
                <label
                  className="min-w-0 flex-1 truncate text-sm"
                  dir="auto"
                  htmlFor={`unlink-target-${row.personId}-${member.workerId}`}
                >
                  {member.name}
                </label>
                <NumericInput
                  id={`unlink-target-${row.personId}-${member.workerId}`}
                  min="0"
                  step={Number.isInteger(unlinkTarget) ? "1" : "0.01"}
                  className="w-24 text-end tabular-nums"
                  disabled={busy}
                  value={unlinkDraft[member.workerId] ?? ""}
                  onChange={(event) =>
                    setUnlinkDraft((current) => ({
                      ...current,
                      [member.workerId]: event.target.value,
                    }))
                  }
                  data-testid={`input-unlink-target-${member.workerId}`}
                />
              </div>
            ))}
            <div className="text-sm font-medium tabular-nums">
              {tr("unlinkSplitAllocated")}: {allocatedTotal / 100} / {unlinkTarget}
            </div>
            {!validSplit && (
              <ErrorText className="text-xs text-destructive" role="alert">
                {tr("unlinkSplitWholeBales")}
              </ErrorText>
            )}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setUnlinkOpen(false)}>
            {tr("cancel")}
          </Button>
          <Button
            type="button"
            disabled={busy || !validSplit}
            onClick={() => unlinkMutation.mutate()}
            data-testid={`button-confirm-unlink-${row.personId}`}
          >
            {unlinkMutation.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
            {tr("unlinkSplitConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
