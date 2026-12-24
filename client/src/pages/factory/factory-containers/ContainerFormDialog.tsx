import { Button } from "@/components/ui/button";
import { FormSubmitButton } from "@/components/FormSubmitButton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { ContainerFormBody } from "./ContainerFormBody";
import type { ContainerFormDialogProps } from "./ContainerFormDialogEnsureDatedAutoFxRate";
import { useContainerFormDialogState } from "./useContainerFormDialogState";
export { ensureDatedAutoFxRate } from "./ContainerFormDialogEnsureDatedAutoFxRate";

export function ContainerFormDialog(props: ContainerFormDialogProps) {
  const {
    AdminDialog,
    activeSuppliers,
    brokerMismatch,
    currency,
    formData,
    fxEffectiveDate,
    fxIsSuggestion,
    fxRate,
    fxRateSource,
    handleSubmit,
    ledgerAccounts,
    onClose,
    open,
    otherChargeLines,
    otherChargesLoaded,
    resetForm,
    selectedSupplier,
    setCurrency,
    setFormData,
    setFxRate,
    setFxRateSource,
    setOtherChargeLines,
    updateMutation,
  } = useContainerFormDialogState(props);

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) {
            resetForm();
            onClose();
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit Container</DialogTitle>
            <DialogDescription>Update container details</DialogDescription>
          </DialogHeader>

          <ContainerFormBody
            formData={formData}
            setFormData={setFormData}
            currency={currency}
            setCurrency={setCurrency}
            fxRate={fxRate}
            setFxRate={setFxRate}
            fxRateSource={fxRateSource}
            setFxRateSource={setFxRateSource}
            fxEffectiveDate={fxEffectiveDate}
            fxIsSuggestion={fxIsSuggestion}
            otherChargeLines={otherChargeLines}
            setOtherChargeLines={setOtherChargeLines}
            activeSuppliers={activeSuppliers}
            selectedSupplier={selectedSupplier}
            brokerMismatch={brokerMismatch}
            ledgerAccounts={ledgerAccounts}
          />

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                resetForm();
                onClose();
              }}
            >
              Cancel
            </Button>
            <FormSubmitButton
              type="button"
              onClick={handleSubmit}
              disabled={!formData.containerNumber || brokerMismatch || !otherChargesLoaded}
              pending={updateMutation.isPending}
              pendingLabel="Saving…"
              data-testid="button-save-container"
            >
              Update
            </FormSubmitButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}
