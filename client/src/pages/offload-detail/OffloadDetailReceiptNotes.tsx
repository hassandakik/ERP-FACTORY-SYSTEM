import type { OffloadDetailData } from "./OffloadDetailChargeRow";

/** Linked-receipt status and current landed-cost adjustment notes above the offload lines. */
export function OffloadDetailReceiptNotes({ offload }: { offload: OffloadDetailData }) {
  return (
    <>
      {offload.goldenCoastOffload && (
        <p className="text-sm text-muted-foreground">Golden Coast goods receipt. Reverse Offload restores Goods OTW and the original charge accounts, then you can offload again with corrected charges.</p>
      )}
      {offload.linkedReceipt && (
        <p className="text-sm text-muted-foreground">
          {offload.optional
            ? offload.linkedReceiptHold
              ? "This linked receipt is suspended (on hold). Its container is back in Tracking and its local charges are optional; stock is unchanged."
              : "This linked receipt is suspended. Its container is back in Tracking."
            : offload.linkedReceiptCorrectionAvailable || offload.linkedReceiptHoldAvailable
              ? "Linked goods receipt. Corrections keep the original posting in its audit history."
              : "Linked goods receipt. Suspend and date correction are not active yet."}
        </p>
      )}
      {Number(offload.managementCostDelta ?? 0) !== 0 && (
        <p className="text-sm">
          Current landed-cost adjustment: USD {offload.managementCostDelta}. Original receipt lines below remain
          unchanged.
        </p>
      )}
    </>
  );
}