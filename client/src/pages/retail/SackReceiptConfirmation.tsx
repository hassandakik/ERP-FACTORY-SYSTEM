import type { SackManagementModel } from "./useSackManagement";
import type { Intake } from "./useSackIntakeQueries";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ConfirmHost";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";
type Mode = "receive" | "book" | "adopt";
function promptFor(record: Intake, mode: Mode) {
  if (mode === "adopt")
    return {
      title: retailText("retail.hasThisFactorySack"),
      description: retailText("retail.confirmPhysicalReceiptAgainst", {
        existingPayableVoucherId: record.existingPayableVoucherId,
      }),
      confirmText: retailText("retail.receiveAgainstVoucher"),
    };
  if (mode === "book")
    return {
      title: retailText("retail.bookTheInvoiceBefore"),
      description: retailText("retail.bookAgainstThisBale", { currency: record.currency, totalCost: record.totalCost }),
      confirmText: retailText("retail.bookSupplierInvoice"),
    };
  return {
    title: retailText("retail.confirmPendingSack"),
    description: retailText("retail.confirmTheSupplierHas"),
    confirmText: retailText("retail.confirmReceipt"),
  };
}
export function SackReceiptConfirmation({ model, record }: { model: SackManagementModel; record: Intake }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  if (!model.canPostReceipt || !["draft", "awaiting_receipt"].includes(record.status)) return null;
  async function post(mode: Mode) {
    if (
      (await confirmAction({ ...promptFor(record, mode), tone: "warning" })) &&
      (await model.postingReviewIsCurrent())
    )
      model.confirm.mutate({ record, mode });
  }
  const disabled = model.disabled || !record.confirmationAvailable;
  return (
    <div className="flex flex-wrap gap-2">
      {record.existingPayableVoucherId ? (
        <Button disabled={disabled} onClick={() => void post("adopt")}>
          {tNode("retail.sackReceiptConfirmation.receiveAgainstVoucher", {
            existingPayableVoucherId: record.existingPayableVoucherId,
          })}
        </Button>
      ) : (
        <>
          <Button disabled={disabled} onClick={() => void post("receive")}>
            {t("retail.sackReceiptConfirmation.confirmPendingReceipt")}
          </Button>
          {record.sourceType === "factory" && Number(record.totalCost) > 0 && (
            <Button variant="outline" disabled={disabled} onClick={() => void post("book")}>
              {t("retail.sackReceiptConfirmation.bookInvoiceBeforeDelivery")}
            </Button>
          )}
        </>
      )}
      {!record.confirmationAvailable && (
        <p className="text-xs text-muted-foreground">
          {t("retail.sackReceiptConfirmation.financialConfirmationIsDisabled")}
        </p>
      )}
    </div>
  );
}
export function SackDraftDiscard({ model, record }: { model: SackManagementModel; record: Intake }) {
  const { t } = useModuleTranslation(retailCatalog);
  const { reviewIsCurrent, discard, disabled } = model;
  return (
    <>
      {record.status === "draft" && !record.existingPayableVoucherId && (
        <Button
          variant="outline"
          disabled={disabled}
          onClick={voidAsync(async () => {
            if (
              (await confirmAction({
                title: t("retail.discardThisIntakeDraft"),
                description: t("retail.noStockOrPayable"),
                confirmText: t("retail.discardDraft"),
                tone: "warning",
              })) &&
              (await reviewIsCurrent())
            )
              discard.mutate(record);
          })}
        >
          {discard.isPending ? t("retail.discarding") : t("retail.discardDraft")}
        </Button>
      )}
    </>
  );
}
