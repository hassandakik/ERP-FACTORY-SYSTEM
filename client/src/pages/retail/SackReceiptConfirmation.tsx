import type { SackManagementModel } from "./useSackManagement";
import type { Intake } from "./useSackIntakeQueries";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ConfirmHost";
type Mode = "receive" | "book" | "adopt";
function promptFor(record: Intake, mode: Mode) {
  if (mode === "adopt")
    return {
      title: "Has this Factory sack arrived?",
      description: `Confirm physical receipt against original supplier voucher #${record.existingPayableVoucherId}. This will not credit the supplier again.`,
      confirmText: "Receive against voucher",
    };
  if (mode === "book")
    return {
      title: "Book the invoice before delivery?",
      description: `Book ${record.currency} ${record.totalCost} against this bale's original dispatch. The sack will remain awaiting physical receipt.`,
      confirmText: "Book supplier invoice",
    };
  return {
    title: "Confirm pending sack?",
    description:
      "Confirm the supplier has not already been credited for this sack. This records the pending inventory asset and supplier payable. No sellable items are added.",
    confirmText: "Confirm receipt",
  };
}
export function SackReceiptConfirmation({ model, record }: { model: SackManagementModel; record: Intake }) {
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
          Receive against voucher #{record.existingPayableVoucherId}
        </Button>
      ) : (
        <>
          <Button disabled={disabled} onClick={() => void post("receive")}>
            Confirm pending receipt
          </Button>
          {record.sourceType === "factory" && Number(record.totalCost) > 0 && (
            <Button variant="outline" disabled={disabled} onClick={() => void post("book")}>
              Book invoice before delivery
            </Button>
          )}
        </>
      )}
      {!record.confirmationAvailable && (
        <p className="text-xs text-muted-foreground">Financial confirmation is disabled.</p>
      )}
    </div>
  );
}
export function SackDraftDiscard({ model, record }: { model: SackManagementModel; record: Intake }) {
  const { reviewIsCurrent, discard, disabled } = model;
  return (
    <>
      {record.status === "draft" && !record.existingPayableVoucherId && (
        <Button
          variant="outline"
          disabled={disabled}
          onClick={async () => {
            if (
              (await confirmAction({
                title: "Discard this intake draft?",
                description:
                  "No stock or payable will be changed. The Factory reservation remains available for a new draft.",
                confirmText: "Discard draft",
                tone: "warning",
              })) &&
              (await reviewIsCurrent())
            )
              discard.mutate(record);
          }}
        >
          {discard.isPending ? "Discarding…" : "Discard draft"}
        </Button>
      )}
    </>
  );
}
