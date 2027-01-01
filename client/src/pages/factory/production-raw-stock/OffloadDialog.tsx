import { ContainerPicker, SubsequentReceiptBanner } from "./OffloadContainerFields";
import { emptyOffload } from "./useOffloadFormFields";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { formatNumber, formatUsd } from "@/lib/format";
import { Plus, Lock } from "lucide-react";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { buildOffloadPayload, materialRateMissing, offloadRateMissing } from "./offloadFormCalculations";
import { useOffloadFormState } from "./useOffloadFormState";
import { OffloadChargeFields } from "./OffloadChargeFields";
import type { OffloadDialogProps, OffloadFormFields } from "./offloadDialogTypes";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";
import { FormDialog } from "@/components/form-dialog/FormDialog";

const OFFLOAD_DATE = {
  type: "date",
  get "aria-label"() {
    return factoryRawText("factory-raw.offloadDate");
  },
} as const;

/** Says when the goods themselves cannot be converted to USD. */
function MaterialRateWarning({ fields }: { fields: OffloadFormFields }) {
  const { t } = useModuleTranslation(factoryCatalog);
  if (!materialRateMissing(fields)) return null;
  return (
    <div className="rounded-md border border-warning-soft-border bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground">
      {t("factory.offloadDialog.materialRateMissing", { currency: fields.currencyCode })}
    </div>
  );
}

/** Says when the commission's currency has no rate; the server looks it up again on save. */
function CommissionRateWarning({ fields }: { fields: OffloadFormFields }) {
  const { tNode: mtNode } = useModuleTranslation(factoryRawCatalog);
  const unpriced =
    fields.commissionFromContainer &&
    fields.containerCommissionCcy !== "USD" &&
    fields.containerCommissionCcy !== fields.currencyCode &&
    !fields.commissionFxRateLoading &&
    !(parseFloat(fields.commissionFxRate) > 0);
  if (!unpriced) return null;
  return (
    <div className="rounded-md border border-warning-soft-border bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground">
      {mtNode("factory-raw.couldNotFetchThe", { containerCommissionCcy: fields.containerCommissionCcy })}
    </div>
  );
}

function RateWarnings({ fields, chargesLocked }: { fields: OffloadFormFields; chargesLocked: boolean }) {
  return (
    <>
      {!chargesLocked && <MaterialRateWarning fields={fields} />}
      <CommissionRateWarning fields={fields} />
    </>
  );
}

/** Nothing chosen, a rate missing, or the commission's rate still being looked up. */
function offloadBlocked(fields: OffloadFormFields, isSubsequentReceipt: boolean) {
  return (
    !fields.selectedContainerId ||
    (!isSubsequentReceipt && offloadRateMissing(fields)) ||
    (fields.commissionFromContainer &&
      fields.containerCommissionCcy !== "USD" &&
      fields.containerCommissionCcy !== fields.currencyCode &&
      fields.commissionFxRateLoading)
  );
}

export function OffloadDialog({
  open,
  onOpenChange,
  availableContainers,
  factorySuppliers,
  ledgerAccounts,
  offloadMutation,
  wrapAdminAction,
}: OffloadDialogProps) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryRawCatalog);
  const {
    form,
    idempotencyKeyRef,
    fields,
    selectedContainer,
    isSubsequentReceipt,
    partialReceiptInfo,
    receiptValue,
    estimatedAvgCostKg,
    setOffloadDate,
    setActualReceivedKg,
    setCostPerKg,
    chargeActions,
    handleContainerSelect,
  } = useOffloadFormState(open, availableContainers, factorySuppliers);

  const handleSubmit = () => {
    if (!fields.selectedContainerId) return;

    // Generate idempotency key lazily on first submit; reuse on retries until dialog closes.
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }
    const payload = buildOffloadPayload(fields, idempotencyKeyRef.current);

    offloadMutation.mutate(payload);
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <Plus className="h-5 w-5 text-success-soft-foreground" />
          {mt("factory-raw.offloadContainer")}
        </span>
      }
      description={mt("factory-raw.registerReceivedWeightAnd")}
      resetValues={emptyOffload}
      onSubmit={() => wrapAdminAction(handleSubmit, mt("factory-raw.offloadContainer"))}
      submitKey="none"
      pending={offloadMutation.isPending}
      submit={{
        disabled: offloadBlocked(fields, isSubsequentReceipt),
        label: mt("factory-raw.confirmOffload"),
        pendingLabel: mt("factory-raw.offloading"),
      }}
      cancel={{ label: mt("factory-raw.cancel") }}
      otherErrors="caller"
      contentClassName="max-w-4xl"
      bodyClassName="gap-6 py-4"
    >
      <div className="grid grid-cols-2 gap-4">
        <ContainerPicker
          containers={availableContainers}
          value={fields.selectedContainerId}
          onSelect={handleContainerSelect}
        />
        <div className="space-y-2">
          <Label>{mt("factory-raw.offloadDate")}</Label>
          <Input {...OFFLOAD_DATE} value={fields.offloadDate} onChange={(e) => setOffloadDate(e.target.value)} />
        </div>
      </div>

      {/* Subsequent receipt info banner */}
      {isSubsequentReceipt && partialReceiptInfo && (
        <SubsequentReceiptBanner info={partialReceiptInfo} container={selectedContainer} receiptValue={receiptValue} />
      )}

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>
            {mtNode("factory-raw.receivedWeightKg", {
              value:
                isSubsequentReceipt && partialReceiptInfo
                  ? ` ${mt("factory-raw.maxKgRemaining", { remaining: String(formatNumber(partialReceiptInfo.remaining)) })}`
                  : "",
            })}
          </Label>
          <NumericInput
            step="0.001"
            value={fields.actualReceivedKg}
            onChange={(e) => setActualReceivedKg(e.target.value)}
            placeholder="0.000"
          />
        </div>
        <div className="space-y-2">
          <Label>{mtNode("factory-raw.baseCostPerKg", { currencyCode: fields.currencyCode })}</Label>
          <NumericInput
            step="0.0001"
            value={fields.costPerKg}
            onChange={(e) => setCostPerKg(e.target.value)}
            placeholder="0.0000"
            disabled={isSubsequentReceipt}
          />
          {isSubsequentReceipt && (
            <p className="text-xs text-muted-foreground">{mt("factory-raw.rateEstablishedAtFirst")}</p>
          )}
        </div>
      </div>

      {isSubsequentReceipt ? (
        <div className="rounded-lg border border-muted bg-muted/30 p-4 text-sm text-muted-foreground flex items-center gap-2">
          <Lock className="h-4 w-4 shrink-0" />
          {mtNode("factory-raw.freightOtherChargesCommission", { currencyCode: selectedContainer?.currencyCode })}
        </div>
      ) : (
        <OffloadChargeFields
          fields={fields}
          actions={chargeActions}
          ledgerAccounts={ledgerAccounts}
          factorySuppliers={factorySuppliers}
        />
      )}

      {/* Warning: commission FX rate couldn't be resolved — user can still submit;
              server will validate and return an error if the rate is truly missing. */}
      <RateWarnings fields={fields} chargesLocked={isSubsequentReceipt} />

      {estimatedAvgCostKg !== null && estimatedAvgCostKg > 0 && (
        <div className="rounded-md border border-success-soft-border bg-success-soft px-4 py-3 flex items-center justify-between">
          <span className="text-sm font-medium text-success-soft-foreground">
            {mt("factory-raw.estimatedAvgCostKg")}
          </span>
          <span className="text-base font-bold font-mono text-success-soft-foreground">
            {formatUsd(estimatedAvgCostKg, 4)} <span className="text-xs font-normal">USD</span>
          </span>
        </div>
      )}
    </FormDialog>
  );
}
