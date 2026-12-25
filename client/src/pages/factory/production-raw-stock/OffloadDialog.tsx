import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { formatNumber } from "@/lib/formatNumber";
import { Button } from "@/components/ui/button";
import { Plus, Info, Lock, ChevronsUpDown, Check } from "lucide-react";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { buildOffloadPayload, materialRateMissing, offloadRateMissing } from "./offloadFormCalculations";
import { useOffloadFormState } from "./useOffloadFormState";
import { OffloadChargeFields } from "./OffloadChargeFields";
import type { OffloadDialogProps, OffloadFormFields } from "./offloadDialogTypes";

const CONTAINER_COMBO = { role: "combobox", "aria-label": "Select Container" } as const;
const OFFLOAD_DATE = { type: "date", "aria-label": "Offload Date" } as const;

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
  const unpriced =
    fields.commissionFromContainer &&
    fields.containerCommissionCcy !== "USD" &&
    fields.containerCommissionCcy !== fields.currencyCode &&
    !fields.commissionFxRateLoading &&
    !(parseFloat(fields.commissionFxRate) > 0);
  if (!unpriced) return null;
  return (
    <div className="rounded-md border border-warning-soft-border bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground">
      Could not fetch the {fields.containerCommissionCcy}/USD exchange rate automatically. The offload will be validated
      by the server — if it fails, check that an exchange rate is configured for {fields.containerCommissionCcy}.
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

export function OffloadDialog({
  open,
  onOpenChange,
  availableContainers,
  factorySuppliers,
  ledgerAccounts,
  offloadMutation,
  wrapAdminAction,
}: OffloadDialogProps) {
  const {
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
    setFreight,
    setFreightAccountId,
    setOtherCharges,
    setOtherChargesAccountId,
    setFreightCurrencyCode,
    setFreightFxRate,
    setOtherChargesCurrencyCode,
    setOtherChargesFxRate,
    setDutyAmount,
    setDutyPending,
    handleContainerSelect,
    handleAddAdditionalCharge,
    handleRemoveAdditionalCharge,
    handleUpdateAdditionalCharge,
  } = useOffloadFormState(open, availableContainers, factorySuppliers);

  const [containerComboOpen, setContainerComboOpen] = useState(false);

  const handleSubmit = () => {
    if (!fields.selectedContainerId) return;

    // Generate idempotency key lazily on first submit; reuse on retries until dialog closes.
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }
    const payload = buildOffloadPayload(fields, idempotencyKeyRef.current);

    offloadMutation.mutate(payload);
  };

  const renderButton = () => (
    <Button
      onClick={() => wrapAdminAction(handleSubmit, "Offload Container")}
      disabled={
        offloadMutation.isPending ||
        !fields.selectedContainerId ||
        // The charge names its missing rate and has a box to type it in.
        (!isSubsequentReceipt && offloadRateMissing(fields)) ||
        // Only block while the commission FX rate is actively fetching.
        // If the fetch completed but returned no rate, the server will
        // validate and return an actionable error — do not silently lock
        // the button with no user-visible explanation.
        (fields.commissionFromContainer &&
          fields.containerCommissionCcy !== "USD" &&
          fields.containerCommissionCcy !== fields.currencyCode &&
          fields.commissionFxRateLoading)
      }
    >
      {offloadMutation.isPending ? "Offloading..." : "Confirm Offload"}
    </Button>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-success-soft-foreground" />
            Offload Container
          </DialogTitle>
          <DialogDescription>
            Register received weight and link container costs to production raw stock.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-6 py-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Select Container</Label>
              <Popover open={containerComboOpen} onOpenChange={setContainerComboOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    {...CONTAINER_COMBO}
                    aria-expanded={containerComboOpen}
                    className="w-full justify-between font-normal"
                  >
                    <span className="truncate">
                      {fields.selectedContainerId
                        ? (() => {
                            const c = availableContainers.find((x) => x.id.toString() === fields.selectedContainerId);
                            return c
                              ? `${c.containerNumber} (${c.totalKg} kg — ${c.supplierName})${c.status === "PARTIALLY_RECEIVED" ? " [Partial]" : ""}`
                              : "Select container...";
                          })()
                        : "Select container..."}
                    </span>
                    <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="p-0" style={{ width: "var(--radix-popover-trigger-width)" }} align="start">
                  <Command>
                    <CommandInput placeholder="Search container number or supplier..." />
                    <CommandList>
                      <CommandEmpty>No container found.</CommandEmpty>
                      <CommandGroup>
                        {availableContainers.map((c) => (
                          <CommandItem
                            key={c.id}
                            value={`${c.containerNumber} ${c.supplierName}`}
                            onSelect={() => {
                              handleContainerSelect(c.id.toString());
                              setContainerComboOpen(false);
                            }}
                          >
                            <Check
                              className={`me-2 h-4 w-4 shrink-0 ${fields.selectedContainerId === c.id.toString() ? "opacity-100" : "opacity-0"}`}
                            />
                            <span className="truncate">
                              {c.containerNumber} ({c.totalKg} kg — {c.supplierName})
                              {c.status === "PARTIALLY_RECEIVED" ? " [Partial]" : ""}
                            </span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-2">
              <Label>Offload Date</Label>
              <Input {...OFFLOAD_DATE} value={fields.offloadDate} onChange={(e) => setOffloadDate(e.target.value)} />
            </div>
          </div>

          {/* Subsequent receipt info banner */}
          {isSubsequentReceipt && partialReceiptInfo && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 space-y-2">
              <div className="flex items-center gap-2 text-blue-700 font-semibold text-sm">
                <Info className="h-4 w-4" />
                Subsequent Receipt — Partial Container
              </div>
              <div className="grid grid-cols-1 gap-2 text-sm text-blue-800 min-[480px]:grid-cols-3">
                <span>
                  Declared: <strong>{formatNumber(partialReceiptInfo.declared)} kg</strong>
                </span>
                <span>
                  Already received: <strong>{formatNumber(partialReceiptInfo.alreadyReceived)} kg</strong>
                </span>
                <span>
                  Remaining: <strong>{formatNumber(partialReceiptInfo.remaining)} kg</strong>
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 text-sm text-blue-800 min-[480px]:grid-cols-2">
                <span>
                  Fixed Landed Cost/KG (USD):{" "}
                  <strong>
                    {selectedContainer?.fixedCostPerKgUsd
                      ? formatNumber(parseFloat(selectedContainer.fixedCostPerKgUsd), 6)
                      : "—"}{" "}
                    USD/kg
                  </strong>
                </span>
                <span>
                  Value of This Receipt:{" "}
                  <strong>{receiptValue != null ? `${formatNumber(receiptValue, 2)} USD` : "—"}</strong>
                </span>
              </div>
              <p className="text-xs text-blue-600 flex items-center gap-1">
                <Lock className="h-3 w-3" />
                Freight, charges, and commission are locked — they were posted on the first receipt. Only the received
                weight applies here.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>
                Received Weight (KG)
                {isSubsequentReceipt && partialReceiptInfo
                  ? ` (max ${formatNumber(partialReceiptInfo.remaining)} kg remaining)`
                  : ""}
              </Label>
              <NumericInput
                step="0.001"
                value={fields.actualReceivedKg}
                onChange={(e) => setActualReceivedKg(e.target.value)}
                placeholder="0.000"
              />
            </div>
            <div className="space-y-2">
              <Label>Base Cost per KG ({fields.currencyCode})</Label>
              <NumericInput
                step="0.0001"
                value={fields.costPerKg}
                onChange={(e) => setCostPerKg(e.target.value)}
                placeholder="0.0000"
                disabled={isSubsequentReceipt}
              />
              {isSubsequentReceipt && (
                <p className="text-xs text-muted-foreground">Rate established at first offload — not editable here.</p>
              )}
            </div>
          </div>

          {isSubsequentReceipt ? (
            <div className="rounded-lg border border-muted bg-muted/30 p-4 text-sm text-muted-foreground flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0" />
              Freight, other charges, commission, duty, and additional charges were recorded on the first receipt and
              are not re-posted here. The fixed landed cost/kg ({selectedContainer?.currencyCode}) already covers the
              full container.
            </div>
          ) : (
            <OffloadChargeFields
              fields={fields}
              setFreight={setFreight}
              setFreightAccountId={setFreightAccountId}
              setFreightCurrencyCode={setFreightCurrencyCode}
              setFreightFxRate={setFreightFxRate}
              setOtherCharges={setOtherCharges}
              setOtherChargesAccountId={setOtherChargesAccountId}
              setOtherChargesCurrencyCode={setOtherChargesCurrencyCode}
              setOtherChargesFxRate={setOtherChargesFxRate}
              setDutyAmount={setDutyAmount}
              setDutyPending={setDutyPending}
              handleAddAdditionalCharge={handleAddAdditionalCharge}
              handleRemoveAdditionalCharge={handleRemoveAdditionalCharge}
              handleUpdateAdditionalCharge={handleUpdateAdditionalCharge}
              ledgerAccounts={ledgerAccounts}
              factorySuppliers={factorySuppliers}
            />
          )}

          {/* Warning: commission FX rate couldn't be resolved — user can still submit;
              server will validate and return an error if the rate is truly missing. */}
          <RateWarnings fields={fields} chargesLocked={isSubsequentReceipt} />

          {estimatedAvgCostKg !== null && estimatedAvgCostKg > 0 && (
            <div className="rounded-md border border-success-soft-border bg-success-soft px-4 py-3 flex items-center justify-between">
              <span className="text-sm font-medium text-success-soft-foreground">Estimated Avg Cost / kg</span>
              <span className="text-base font-bold font-mono text-success-soft-foreground">
                ${estimatedAvgCostKg.toFixed(4)} <span className="text-xs font-normal">USD</span>
              </span>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-4">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            {renderButton()}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
