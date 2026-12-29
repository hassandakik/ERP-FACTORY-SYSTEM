import type { SackManagementModel } from "./useSackManagement";
import type { Intake } from "./useSackIntakeQueries";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ConfirmHost";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";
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
                { label: t("retail.sack"), value: record.sackReference },
                { label: t("retail.receipt3"), value: record.operationId },
                { label: t("retail.cost"), value: `${record.totalCost} ${record.currency}` },
              ],
              confirmText: t("retail.reverseReceipt"),
              tone: "warning",
            })) &&
            (await reversalReviewIsCurrent())
          )
            reverse.mutate({ record, reason: `Reverse ${record.status} external sack receipt #${record.operationId}` });
        })}
      >
        {reverse.isPending ? t("retail.reversing") : copy.action}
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
      heading: retailText("retail.reverseSubmittedExternalSack"),
      title: retailText("retail.removeThisSackFrom"),
      description: retailText("retail.confirmTheSupplierAccepted"),
      action: retailText("retail.reverseSubmittedSack"),
    };
  return {
    heading: retailText("retail.reverseUnopenedExternalSack"),
    title: retailText("retail.reverseSupplierCreditAnd"),
    description: retailText("retail.confirmTheExternalSupplier"),
    action: retailText("retail.reversePendingSack"),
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
              reversalVoucherId: record.reversalVoucherId ?? t("retail.noneZeroCost"),
            })}
          </p>
          {record.reversedFromStatus === "submitted" && (
            <p>
              {tNode("retail.sackReceiptReversal.submissionReversalVoucher", {
                submissionReversalVoucherId: record.submissionReversalVoucherId ?? t("retail.noneZeroCost"),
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
          <SackReceiptRestore model={model} record={record} />
        </div>
      )}
      {record.status === "submitted" && (
        <>
          <p className="text-sm">
            {tNode("retail.sackReceiptReversal.submittedToReceivingInventoryPiecesReclassificat", {
              quantity: record.quantity ?? 0,
              reclassificationVoucherId: record.reclassificationVoucherId ?? t("retail.noneZeroCost"),
            })}
          </p>
          <Button variant="outline" disabled={disabled} onClick={() => setOffloadSack(record.operationId)}>
            {access.offload ? t("retail.offloadMovementHistory") : t("retail.movementHistory")}
          </Button>
        </>
      )}
    </>
  );
}

function canRestore(model: SackManagementModel, record: Intake) {
  return (
    record.receiptKind === "external" &&
    record.sourceType === "external" &&
    record.reversedFromStatus === "pending" &&
    !record.contents?.length &&
    model.canReverse &&
    record.reversalAvailable
  );
}
function SackReceiptRestore({ model, record }: { model: SackManagementModel; record: Intake }) {
  const { t } = useModuleTranslation(retailCatalog);
  if (!canRestore(model, record)) return null;
  const request = async () => {
    const approved = await confirmAction({
      title: t("retail.restoreOriginalSackReceipt"),
      description: t("retail.restoreOriginalSackReceiptDescription"),
      details: [
        { label: t("retail.sack"), value: record.sackReference },
        { label: t("retail.cost"), value: `${record.totalCost} ${record.currency}` },
      ],
      confirmText: t("retail.restoreOriginalSackReceipt"),
      tone: "warning",
    });
    if (approved && (await model.reversalReviewIsCurrent()))
      model.reverse.mutate({
        record,
        restore: true,
        reason: `Restore original unopened external sack receipt #${record.operationId}`,
      });
  };
  return (
    <Button variant="outline" disabled={model.disabled || model.detail.isFetching} onClick={voidAsync(request)}>
      {t("retail.restoreOriginalSackReceipt")}
    </Button>
  );
}
