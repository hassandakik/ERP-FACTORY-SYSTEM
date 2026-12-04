import type { SackManagementModel } from "./useSackManagement";
import type { Intake } from "./useSackIntakeQueries";
import { Button } from "@/components/ui/button";
import { confirmAction, promptText } from "@/components/ConfirmHost";
export function SackReceiptReversal({ model, record }: { model: SackManagementModel; record: Intake }) {
  const { detail, canReverse, reversalReviewIsCurrent, reverse, disabled } = model;
  return (
    <>
      {(record.status === "pending" || record.status === "submitted") &&
        record.receiptKind === "external" &&
        canReverse && (
          <div className="rounded-md border p-3 space-y-2">
            <p className="text-sm font-medium">
              {record.status === "submitted" ? "Reverse submitted external sack" : "Reverse unopened external sack"}
            </p>
            <p className="text-xs text-muted-foreground">
              All pieces must be on hand to reverse an unsettled receipt. Receive outstanding transfers and restock
              customer returns first. The reversal removes the pieces from their current locations and records the
              correcting journals.
            </p>
            <Button
              variant="outline"
              disabled={disabled || !record.reversalAvailable || detail.isFetching}
              onClick={async () => {
                const reason = await promptText({
                  title: "Reason for reversing this external sack",
                  label: "Reversal reason",
                  minLength: 10,
                  confirmText: "Review reversal",
                });
                if (!reason || reason.trim().length > 1000) return;
                if (
                  (await confirmAction({
                    title:
                      record.status === "submitted"
                        ? "Remove this sack from its current locations?"
                        : "Reverse supplier credit and pending inventory?",
                    description:
                      record.status === "submitted"
                        ? "Confirm the supplier accepted the reversal and no payment or advance needs allocation. All pieces must be on hand. The system removes them from their current locations and reverses the related journals. Return and restock sold pieces first."
                        : "Confirm the external supplier has accepted this unopened sack reversal and no payment or advance needs allocation.",
                    confirmText: "Reverse receipt",
                    tone: "warning",
                  })) &&
                  (await reversalReviewIsCurrent())
                )
                  reverse.mutate({ record, reason: reason.trim() });
              }}
            >
              {reverse.isPending
                ? "Reversing…"
                : record.status === "submitted"
                  ? "Reverse submitted sack"
                  : "Reverse pending sack"}
            </Button>
            {!record.reversalAvailable && (
              <p className="text-xs text-muted-foreground">
                Financial reversal is disabled pending integration verification.
              </p>
            )}
          </div>
        )}
    </>
  );
}
export function SackReceiptHistory({ model, record }: { model: SackManagementModel; record: Intake }) {
  const { access, setOffloadSack, disabled } = model;
  return (
    <>
      {record.status === "reversed" && (
        <div className="rounded border p-3 text-sm">
          <strong>Reversed receipt retained for audit</strong>
          <p>Reversal voucher: {record.reversalVoucherId ?? "None (zero cost)"}</p>
          {record.reversedFromStatus === "submitted" && (
            <p>Submission reversal voucher: {record.submissionReversalVoucherId ?? "None (zero cost)"}</p>
          )}
          {record.offloadReversalVoucherId && (
            <p>Stock distribution correction voucher: #{record.offloadReversalVoucherId}</p>
          )}
          <p>{record.reversalReason}</p>
        </div>
      )}
      {record.status === "submitted" && (
        <p className="text-sm">
          Submitted to receiving inventory · {record.quantity ?? 0} pieces · Reclassification voucher #
          {record.reclassificationVoucherId ?? "None (zero cost)"}. Original supplier credit preserved.
        </p>
      )}
      {record.status === "submitted" && (
        <Button variant="outline" disabled={disabled} onClick={() => setOffloadSack(record.operationId)}>
          {access.offload ? "Offload / movement history" : "Movement history"}
        </Button>
      )}
    </>
  );
}
