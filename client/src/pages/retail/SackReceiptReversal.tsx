import type { SackManagementModel } from "./useSackManagement";
import type { Intake } from "./useSackIntakeQueries";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ConfirmHost";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";
export function SackReceiptReversal({ model, record }: { model: SackManagementModel; record: Intake }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { detail, canReverse, reversalReviewIsCurrent, reverse, disabled } = model;
  if (!(["pending", "submitted"].includes(record.status) && record.receiptKind === "external" && canReverse))
    return null;
  const copy = reversalCopy(record.status);
  return (
    <div className="rounded-md border p-3 space-y-2">
      <p className="text-sm font-medium">{copy.heading}</p>
      <p className="text-xs text-muted-foreground">{t("retail.sackReceiptReversal.allPiecesMustBeOnHand")}</p>
      <Button
        variant="outline"
        disabled={disabled || !record.reversalAvailable || detail.isFetching}
        onClick={voidAsync(async () => {
          if (
            (await confirmAction({
              title: copy.title,
              description: copy.description,
              details: [
                { label: "Sack", value: record.sackReference },
                { label: "Receipt", value: record.operationId },
                { label: "Cost", value: `${record.totalCost} ${record.currency}` },
              ],
              confirmText: "Reverse receipt",
              tone: "warning",
            })) &&
            (await reversalReviewIsCurrent())
          )
            reverse.mutate({ record, reason: `Reverse ${record.status} external sack receipt #${record.operationId}` });
        })}
      >
        {reverse.isPending ? "Reversing…" : copy.action}
      </Button>
      {!record.reversalAvailable && (
        <p className="text-xs text-muted-foreground">
          {t("retail.sackReceiptReversal.financialReversalIsDisabledPendingIntegration")}
        </p>
      )}
    </div>
  );
}
function reversalCopy(status: Intake["status"]) {
  if (status === "submitted")
    return {
      heading: "Reverse submitted external sack",
      title: "Remove this sack from its current locations?",
      description:
        "Confirm the supplier accepted the reversal and no payment or advance needs allocation. All pieces must be on hand. The system removes them from their current locations and reverses the related journals. Return and restock sold pieces first.",
      action: "Reverse submitted sack",
    };
  return {
    heading: "Reverse unopened external sack",
    title: "Reverse supplier credit and pending inventory?",
    description:
      "Confirm the external supplier has accepted this unopened sack reversal and no payment or advance needs allocation.",
    action: "Reverse pending sack",
  };
}
export function SackReceiptHistory({ model, record }: { model: SackManagementModel; record: Intake }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { access, setOffloadSack, disabled } = model;
  return (
    <>
      {record.status === "reversed" && (
        <div className="rounded border p-3 text-sm">
          <strong>{t("retail.sackReceiptReversal.reversedReceiptRetainedForAudit")}</strong>
          <p>
            {tNode("retail.sackReceiptReversal.reversalVoucher", {
              reversalVoucherId: record.reversalVoucherId ?? "None (zero cost)",
            })}
          </p>
          {record.reversedFromStatus === "submitted" && (
            <p>
              {tNode("retail.sackReceiptReversal.submissionReversalVoucher", {
                submissionReversalVoucherId: record.submissionReversalVoucherId ?? "None (zero cost)",
              })}
            </p>
          )}
          {record.offloadReversalVoucherId && (
            <p>
              {tNode("retail.sackReceiptReversal.stockDistributionCorrectionVoucher", {
                offloadReversalVoucherId: record.offloadReversalVoucherId,
              })}
            </p>
          )}
          <p>{record.reversalReason}</p>
        </div>
      )}
      {record.status === "submitted" && (
        <>
          <p className="text-sm">
            {tNode("retail.sackReceiptReversal.submittedToReceivingInventoryPiecesReclassificat", {
              quantity: record.quantity ?? 0,
              reclassificationVoucherId: record.reclassificationVoucherId ?? "None (zero cost)",
            })}
          </p>
          <Button variant="outline" disabled={disabled} onClick={() => setOffloadSack(record.operationId)}>
            {access.offload ? "Offload / movement history" : "Movement history"}
          </Button>
        </>
      )}
    </>
  );
}
