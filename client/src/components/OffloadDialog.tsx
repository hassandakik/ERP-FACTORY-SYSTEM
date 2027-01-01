import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Plus, X } from "lucide-react";
import { OffloadCorrectionFields } from "./OffloadCorrectionFields";
import { OffloadCalculationSummary } from "./OffloadCalculationSummary";
import { AccountCombobox, LocationCombobox } from "./OffloadDialogComboboxes";
import { useOffloadDialogModel, type OffloadDialogModel } from "./OffloadDialogModel";
import { OffloadDialogSpChargeFields } from "./OffloadDialogSpChargeFields";
import { OfflineReviewDraftControls } from "./OfflineReviewDraftControls";
import type { LinkedContainerTrade } from "@/pages/containers/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadCatalog, offloadText } from "@/i18n/catalog/offload";
import { FormDialog } from "@/components/form-dialog/FormDialog";

export interface OffloadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  containerId: number;
  containerNumber: string;
  totalBales: number;
  linkedTrade?: LinkedContainerTrade;
}

export function OffloadDialog({
  open,
  onOpenChange,
  containerId,
  containerNumber,
  totalBales,
  linkedTrade,
}: OffloadDialogProps) {
  const { t } = useModuleTranslation(offloadCatalog);
  const m = useOffloadDialogModel({ open, onOpenChange, containerId, containerNumber, totalBales, linkedTrade });
  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      contentClassName="max-w-lg max-h-[90vh] overflow-y-auto"
      form={m.form}
      resetValues={() => m.form.getValues()}
      title={`${m.correcting ? t("offload.correctLinkedOffload") : t("offload.offloadContainer")} ${containerNumber}`}
      description={offloadDescription(m)}
      bodyClassName="gap-5"
      onSubmit={m.handleSubmit}
      otherErrors="caller"
      pending={m.offloadMutation.isPending}
      submit={{
        disabled: offloadSubmitDisabled(m),
        hidden: !m.recordChanges.allowed,
        label: offloadSubmitLabel(m),
        pendingLabel: t("offload.saving"),
        testId: "button-offload",
      }}
      cancel={{ label: t("offload.cancel"), testId: "button-cancel" }}
    >
      {m.correcting && <OffloadCorrectionFields m={m} />}
      {/* Offload Date */}
      <div className="space-y-1.5">
        <Label htmlFor="offload-date" className="text-sm font-medium">
          {t("offload.offloadDate")}
        </Label>
        <OffloadDateSection m={m} />
      </div>

      <fieldset
        disabled={m.correcting && m.correctionAction === "reverse"}
        className={m.correcting && m.correctionAction === "reverse" ? "hidden" : "space-y-5"}
      >
        {/* Charges section */}
        <fieldset
          disabled={!!m.linkedTrade && !m.localChargesAllowed}
          className="rounded-lg border bg-muted/30 p-4 space-y-4"
        >
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            {t("offload.landedCharges")}
          </p>
          {m.linkedTrade && (
            <p className="text-sm text-muted-foreground">
              {m.localChargesAllowed ? t("offload.localDutiesTransport") : t("offload.confirmedPoCharges")}
            </p>
          )}

          {m.isSpCompany ? <OffloadDialogSpChargeFields m={m} /> : <ErpOffloadCharges m={m} />}
        </fieldset>
        <ReceivingWarnings model={m} />
        {/* Destination Location */}
        <div className="space-y-1.5">
          <Label htmlFor="location" className="text-sm font-medium">
            {t("offload.destinationLocation")}
          </Label>
          <LocationCombobox
            value={m.locationId?.toString() || ""}
            onValueChange={(value) => m.setLocationId(parseInt(value))}
            locations={m.locations}
            placeholder={t("offload.selectLocation")}
            testId="select-location"
          />
        </div>

        <OffloadCalculationSummary m={m} totalBales={totalBales} />
      </fieldset>
      {m.offlineDelivery.offline && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.offlineDelivery.canQueueOffload ? t("offload.offloadSavedDevice") : t("offload.receiptNeeds")}
        </p>
      )}
      <OfflineReviewDraftControls {...m.offlineDelivery.reviewDraft} disabled={m.offloadMutation.isPending} />
    </FormDialog>
  );
}

function OffloadDateSection({ m }: { m: ReturnType<typeof useOffloadDialogModel> }) {
  return (
    <Input
      id="offload-date"
      type="date"
      value={m.offloadDate}
      onChange={(e) => m.setOffloadDate(e.target.value)}
      data-testid="input-offload-date"
    />
  );
}

function offloadDescription(m: OffloadDialogModel) {
  if (m.correcting) return offloadText("offload.correctOriginal");
  if (m.linkedTrade) return offloadText("offload.receiveConfirmed");
  return m.isSpCompany ? offloadText("offload.setOffloadDateEnter") : offloadText("offload.enterChargesSelect");
}

function offloadSubmitLabel(m: OffloadDialogModel) {
  if (m.offlineDelivery.offline) return offloadText("offload.queueOffload");
  if (!m.correcting) return offloadText("offload.offloadContainer");
  return m.correctionAction === "reverse"
    ? offloadText("offload.reverseLinkedOffload")
    : offloadText("offload.saveCorrectedOffload");
}

function offloadSubmitDisabled(m: OffloadDialogModel) {
  return (
    m.offlineDelivery.reviewDraft.busy ||
    (m.offlineDelivery.offline && !m.offlineDelivery.canQueueOffload) ||
    (!m.locationId && !(m.correcting && m.correctionAction === "reverse")) ||
    (!!m.linkedTrade && !m.canSubmitLinkedReceipt)
  );
}

function ReceivingWarnings({ model }: { model: ReturnType<typeof useOffloadDialogModel> }) {
  const { t } = useModuleTranslation(offloadCatalog);
  const { linkedTrade, receivingOptions, correcting } = model;
  if (!linkedTrade) return null;
  const alreadyReceived = linkedTrade.received && !correcting;
  const missingAccount = receivingOptions.data && receivingOptions.data.inventoryAccountStatus !== "ready";
  if (![alreadyReceived, receivingOptions.isLoading, receivingOptions.isError, missingAccount].some(Boolean))
    return null;
  return (
    <div className="space-y-2 rounded border p-3 text-sm">
      {receivingOptions.isLoading && <p>{t("offload.checkingDestination")}</p>}
      {receivingOptions.isError && <p className="text-destructive">{t("offload.couldNotVerify")}</p>}
      {missingAccount && <p className="text-destructive">{t("offload.destinationInventory")}</p>}
      {alreadyReceived && <p>{t("offload.linkedContainer")}</p>}
    </div>
  );
}

/** Duties, transport and other charges, each paid from its own account. */
function ErpOffloadCharges({ m }: { m: OffloadDialogModel }) {
  const { t } = useModuleTranslation(offloadCatalog);
  return (
    <>
      {/* ERP — Duties */}
      <div className="space-y-1.5">
        <Label className="text-sm font-medium">{t("offload.duties")}</Label>
        <div className="grid grid-cols-2 gap-2">
          <NumericInput
            step="0.01"
            min="0"
            placeholder={t("offload.amount")}
            value={m.duties}
            onChange={(e) => m.setDuties(e.target.value)}
            data-testid="input-duties"
          />
          <AccountCombobox
            value={m.dutiesAccountId}
            onValueChange={m.setDutiesAccountId}
            accounts={m.chargeAccounts}
            placeholder={t("offload.selectAccount")}
            disabled={parseFloat(m.duties) === 0}
            testId="select-duties-account"
          />
        </div>
      </div>

      {/* ERP — Transport Fees */}
      <div className="space-y-1.5">
        <Label className="text-sm font-medium">{t("offload.transportFees")}</Label>
        <div className="grid grid-cols-2 gap-2">
          <NumericInput
            step="0.01"
            min="0"
            placeholder={t("offload.amount")}
            value={m.transportFees}
            onChange={(e) => m.setTransportFees(e.target.value)}
            data-testid="input-transport-fees"
          />
          <AccountCombobox
            value={m.transportAccountId}
            onValueChange={m.setTransportAccountId}
            accounts={m.chargeAccounts}
            placeholder={t("offload.selectAccount")}
            disabled={parseFloat(m.transportFees) === 0}
            testId="select-transport-account"
          />
        </div>
      </div>

      {/* ERP — Additional Charges */}
      <AdditionalCharges m={m} />
    </>
  );
}

function AdditionalCharges({ m }: { m: OffloadDialogModel }) {
  const { t } = useModuleTranslation(offloadCatalog);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-sm font-medium text-muted-foreground">{t("offload.additionalCharges")}</Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={m.handleAddCharge}
          className="gap-1.5 h-7 text-xs"
          data-testid="button-add-charge"
        >
          <Plus className="h-3 w-3" />
          {t("offload.add")}
        </Button>
      </div>
      {m.additionalCharges.length > 0 && (
        <div className="space-y-2">
          {m.additionalCharges.map((charge) => (
            <div key={charge.id} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-start">
              <Input
                placeholder={t("offload.description")}
                value={charge.description}
                onChange={(e) => m.handleUpdateCharge(charge.id, "description", e.target.value)}
                className="col-span-2 sm:col-span-4"
                data-testid={`input-charge-description-${charge.id}`}
              />
              <NumericInput
                step="0.01"
                min="0"
                placeholder={t("offload.amount")}
                value={charge.amount}
                onChange={(e) => m.handleUpdateCharge(charge.id, "amount", e.target.value)}
                className="col-span-1 sm:col-span-3"
                data-testid={`input-charge-amount-${charge.id}`}
              />
              <div className="col-span-2 sm:col-span-4">
                <AccountCombobox
                  value={charge.ledgerAccountId}
                  onValueChange={(value) => m.handleUpdateCharge(charge.id, "ledgerAccountId", value)}
                  accounts={m.chargeAccounts}
                  placeholder={t("offload.selectAccount")}
                  testId={`select-charge-account-${charge.id}`}
                />
              </div>
              <Button
                aria-label={t("offload.remove")}
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => m.handleRemoveCharge(charge.id)}
                className="col-span-1 justify-self-end sm:col-span-1"
                data-testid={`button-remove-charge-${charge.id}`}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
