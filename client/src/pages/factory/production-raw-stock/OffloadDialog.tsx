import type { OffloadContainer } from "@/pages/factory/production-raw-stock/offloadDialogTypes";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Plus, Info, Lock, ChevronsUpDown, Check } from "lucide-react";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { buildOffloadPayload, materialRateMissing, offloadRateMissing } from "./offloadFormCalculations";
import { useOffloadFormState } from "./useOffloadFormState";
import { OffloadChargeFields } from "./OffloadChargeFields";
import type { OffloadDialogProps, OffloadFormFields } from "./offloadDialogTypes";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

const CONTAINER_COMBO = {
  role: "combobox",
  get "aria-label"() {
    return factoryRawText("factory-raw.selectContainer");
  },
} as const;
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
      onClick={() => wrapAdminAction(handleSubmit, mt("factory-raw.offloadContainer"))}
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
      {offloadMutation.isPending ? mt("factory-raw.offloading") : mt("factory-raw.confirmOffload")}
    </Button>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <OffloadContainerDialogHeader />
        <div className="space-y-6 py-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>{mt("factory-raw.selectContainer")}</Label>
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
                              ? mt("factory-raw.kg9", {
                                  containerNumber: String(c.containerNumber),
                                  totalKg: String(c.totalKg),
                                  supplierName: String(c.supplierName),
                                  value: String(
                                    c.status === "PARTIALLY_RECEIVED" ? ` ${mt("factory-raw.partial")}` : ""
                                  ),
                                })
                              : mt("factory-raw.selectContainer2");
                          })()
                        : mt("factory-raw.selectContainer2")}
                    </span>
                    <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="p-0" style={{ width: "var(--radix-popover-trigger-width)" }} align="start">
                  <Command>
                    <CommandInput placeholder={mt("factory-raw.searchContainerNumberOr")} />
                    <CommandList>
                      <CommandEmpty>{mt("factory-raw.noContainerFound")}</CommandEmpty>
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
                            <KgSection c={c} />
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-2">
              <Label>{mt("factory-raw.offloadDate")}</Label>
              <Input {...OFFLOAD_DATE} value={fields.offloadDate} onChange={(e) => setOffloadDate(e.target.value)} />
            </div>
          </div>

          {/* Subsequent receipt info banner */}
          {isSubsequentReceipt && partialReceiptInfo && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 space-y-2">
              <div className="flex items-center gap-2 text-blue-700 font-semibold text-sm">
                <Info className="h-4 w-4" />
                {mt("factory-raw.subsequentReceiptPartialContai")}
              </div>
              <div className="grid grid-cols-1 gap-2 text-sm text-blue-800 min-[480px]:grid-cols-3">
                <span>
                  {mtNode("factory-raw.declared", {
                    strong: (
                      <strong>
                        {mtNode("factory-raw.kg10", { declared: formatNumber(partialReceiptInfo.declared) })}
                      </strong>
                    ),
                  })}
                </span>
                <span>
                  {mtNode("factory-raw.alreadyReceived", {
                    strong: (
                      <strong>
                        {mtNode("factory-raw.kg11", {
                          alreadyReceived: formatNumber(partialReceiptInfo.alreadyReceived),
                        })}
                      </strong>
                    ),
                  })}
                </span>
                <span>
                  {mtNode("factory-raw.remaining2", {
                    strong: (
                      <strong>
                        {mtNode("factory-raw.kg8", { remaining: formatNumber(partialReceiptInfo.remaining) })}
                      </strong>
                    ),
                  })}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 text-sm text-blue-800 min-[480px]:grid-cols-2">
                <span>
                  {mtNode("factory-raw.fixedLandedCostKg", {
                    value: (
                      <strong>
                        {selectedContainer?.fixedCostPerKgUsd
                          ? formatNumber(parseFloat(selectedContainer.fixedCostPerKgUsd), { maximumFractionDigits: 6 })
                          : "—"}{" "}
                        USD/kg
                      </strong>
                    ),
                  })}
                </span>
                <span>
                  {mtNode("factory-raw.valueOfThisReceipt", {
                    value: <strong>{receiptValue != null ? `${formatNumber(receiptValue)} USD` : "—"}</strong>,
                  })}
                </span>
              </div>
              <p className="text-xs text-blue-600 flex items-center gap-1">
                <Lock className="h-3 w-3" />
                {mt("factory-raw.freightChargesAndCommission")}
              </p>
            </div>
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
                ${estimatedAvgCostKg.toFixed(4)} <span className="text-xs font-normal">USD</span>
              </span>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-4">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {mt("factory-raw.cancel")}
            </Button>
            {renderButton()}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function KgSection({ c }: { c: OffloadContainer }) {
  const { tNode: mtNode, t: mt } = useModuleTranslation(factoryRawCatalog);
  return (
    <span className="truncate">
      {mtNode("factory-raw.kg9", {
        containerNumber: c.containerNumber,
        totalKg: c.totalKg,
        supplierName: c.supplierName,
        value: c.status === "PARTIALLY_RECEIVED" ? ` ${mt("factory-raw.partial")}` : "",
      })}
    </span>
  );
}

function OffloadContainerDialogHeader() {
  const { t: mt } = useModuleTranslation(factoryRawCatalog);
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <Plus className="h-5 w-5 text-success-soft-foreground" />
        {mt("factory-raw.offloadContainer")}
      </DialogTitle>
      <DialogDescription>{mt("factory-raw.registerReceivedWeightAnd")}</DialogDescription>
    </DialogHeader>
  );
}
