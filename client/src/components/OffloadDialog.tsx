import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Plus, X } from "lucide-react";
import { formatNumber } from "@/lib/formatNumber";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { AccountCombobox, LocationCombobox } from "./OffloadDialogComboboxes";
import { useOffloadDialogModel } from "./OffloadDialogModel";
import { OffloadDialogSpChargeFields } from "./OffloadDialogSpChargeFields";
import type { LinkedContainerTrade } from "@/pages/containers/types";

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
  const formatDisplayUsd = useDisplayUsdFormatter();
  const m = useOffloadDialogModel({ open, onOpenChange, containerId, containerNumber, totalBales, linkedTrade });

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader className="pb-2">
          <DialogTitle className="text-lg">
            {m.correcting ? "Correct linked offload" : "Offload Container"} {containerNumber}
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">
            {m.correcting
              ? "Correct the original receipt with exact compensating entries. A replacement records the revised receipt without deleting the original history."
              : m.linkedTrade
                ? "Receive the confirmed purchase into the selected ERP warehouse. Offloading confirms receipt and automatically records any stock shortage settlement. The original purchase and intercompany balances stay intact."
                : m.isSpCompany
                  ? "Set the offload date, enter any landed charges, and choose a destination location."
                  : "Enter charges, select accounts, and choose a destination. The total cost per bale will be recalculated automatically."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={m.handleSubmit} className="space-y-5" noValidate>
          {m.correcting && (
            <div className="space-y-3 rounded border p-3 text-sm">
              <Label>Correction action</Label>
              <label className="flex gap-2">
                <input
                  type="radio"
                  name="linked-correction"
                  checked={m.correctionAction === "replace"}
                  onChange={() => m.setCorrectionAction("replace")}
                />
                Edit and replace offload
              </label>
              <label className="flex gap-2">
                <input
                  type="radio"
                  name="linked-correction"
                  checked={m.correctionAction === "reverse"}
                  onChange={() => m.setCorrectionAction("reverse")}
                />
                Reverse offload and return to OTW
              </label>
              <label>
                Correction reason
                <Input
                  value={m.correctionReason}
                  onChange={(e) => m.setCorrectionReason(e.target.value)}
                  maxLength={1000}
                />
              </label>
              <label>
                Local charge correction evidence
                <Input
                  value={m.localChargeEvidence}
                  onChange={(e) => m.setLocalChargeEvidence(e.target.value)}
                  placeholder="Actual refund, reclassification or no local charges"
                  maxLength={2000}
                />
              </label>
              <label className="flex gap-2 items-start">
                <input
                  type="checkbox"
                  checked={m.confirmedLocalChargeCorrection}
                  onChange={(e) => m.setConfirmedLocalChargeCorrection(e.target.checked)}
                />
                I confirm the actual local charge correction (or no local charges); do not reverse any supplier or
                linked payment.
              </label>
            </div>
          )}
          {/* Offload Date */}
          <div className="space-y-1.5">
            <Label htmlFor="offload-date" className="text-sm font-medium">
              Offload Date
            </Label>
            <Input
              id="offload-date"
              type="date"
              value={m.offloadDate}
              onChange={(e) => m.setOffloadDate(e.target.value)}
              data-testid="input-offload-date"
            />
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
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Landed Charges</p>
              {m.linkedTrade && (
                <p className="text-sm text-muted-foreground">
                  {m.localChargesAllowed
                    ? "Local duties, transport and other charges are posted only in this ERP company and added to received stock value. The Properties purchase remains unchanged."
                    : "The confirmed PO charges are already included. Local charges are not supported for this receipt."}
                </p>
              )}

              {m.isSpCompany ? (
                <OffloadDialogSpChargeFields m={m} />
              ) : (
                <>
                  {/* ERP — Duties */}
                  <div className="space-y-1.5">
                    <Label className="text-sm font-medium">Duties</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <NumericInput
                        step="0.01"
                        min="0"
                        placeholder="Amount"
                        value={m.duties}
                        onChange={(e) => m.setDuties(e.target.value)}
                        data-testid="input-duties"
                      />
                      <AccountCombobox
                        value={m.dutiesAccountId}
                        onValueChange={m.setDutiesAccountId}
                        accounts={m.chargeAccounts}
                        placeholder="Select account"
                        disabled={parseFloat(m.duties) === 0}
                        testId="select-duties-account"
                      />
                    </div>
                  </div>

                  {/* ERP — Transport Fees */}
                  <div className="space-y-1.5">
                    <Label className="text-sm font-medium">Transport Fees</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <NumericInput
                        step="0.01"
                        min="0"
                        placeholder="Amount"
                        value={m.transportFees}
                        onChange={(e) => m.setTransportFees(e.target.value)}
                        data-testid="input-transport-fees"
                      />
                      <AccountCombobox
                        value={m.transportAccountId}
                        onValueChange={m.setTransportAccountId}
                        accounts={m.chargeAccounts}
                        placeholder="Select account"
                        disabled={parseFloat(m.transportFees) === 0}
                        testId="select-transport-account"
                      />
                    </div>
                  </div>

                  {/* ERP — Additional Charges */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-sm font-medium text-muted-foreground">Additional Charges</Label>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={m.handleAddCharge}
                        className="gap-1.5 h-7 text-xs"
                        data-testid="button-add-charge"
                      >
                        <Plus className="h-3 w-3" />
                        Add
                      </Button>
                    </div>
                    {m.additionalCharges.length > 0 && (
                      <div className="space-y-2">
                        {m.additionalCharges.map((charge) => (
                          <div key={charge.id} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-start">
                            <Input
                              placeholder="Description"
                              value={charge.description}
                              onChange={(e) => m.handleUpdateCharge(charge.id, "description", e.target.value)}
                              className="col-span-2 sm:col-span-4"
                              data-testid={`input-charge-description-${charge.id}`}
                            />
                            <NumericInput
                              step="0.01"
                              min="0"
                              placeholder="Amount"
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
                                placeholder="Select account"
                                testId={`select-charge-account-${charge.id}`}
                              />
                            </div>
                            <Button
                              aria-label="Remove"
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
                </>
              )}
            </fieldset>

            {m.linkedTrade &&
              ((m.linkedTrade.received && !m.correcting) ||
                m.receivingOptions.isLoading ||
                m.receivingOptions.isError ||
                (m.receivingOptions.data && m.receivingOptions.data.inventoryAccountStatus !== "ready")) && (
                <div className="space-y-2 rounded border p-3 text-sm">
                  {m.receivingOptions.isLoading && <p>Checking destination inventory account…</p>}
                  {m.receivingOptions.isError && (
                    <p className="text-destructive">Could not verify receiving options.</p>
                  )}
                  {m.receivingOptions.data && m.receivingOptions.data.inventoryAccountStatus !== "ready" && (
                    <p className="text-destructive">Destination INVENTORY account must be uniquely configured.</p>
                  )}
                  {m.linkedTrade.received && !m.correcting && (
                    <p>This linked container is already received. A second receipt is not allowed.</p>
                  )}
                </div>
              )}

            {/* Destination Location */}
            <div className="space-y-1.5">
              <Label htmlFor="location" className="text-sm font-medium">
                Destination Location
              </Label>
              <LocationCombobox
                value={m.locationId?.toString() || ""}
                onValueChange={(value) => m.setLocationId(parseInt(value))}
                locations={m.locations}
                placeholder="Select a location"
                testId="select-location"
              />
            </div>

            {/* Calculation Summary */}
            {(m.totalCharges > 0 || totalBales > 0) && (
              <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Summary</p>
                <div className="space-y-1.5 text-sm">
                  {m.manualCharges > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Manual Charges</span>
                      <span className="font-medium tabular-nums">{formatDisplayUsd(m.manualCharges, 0, 2)}</span>
                    </div>
                  )}
                  {m.poChargesTotal > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">PO Charges (Freight, Docs, etc.)</span>
                      <span className="font-medium tabular-nums">{formatDisplayUsd(m.poChargesTotal, 0, 2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold border-t pt-2 mt-1">
                    <span>Total Charges</span>
                    <span className="tabular-nums" data-testid="text-total-charges">
                      {formatDisplayUsd(m.totalCharges, 0, 2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Total Bales</span>
                    <span className="tabular-nums" data-testid="text-total-bales">
                      {formatNumber(totalBales)}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold border-t pt-2 mt-1">
                    <span>Cost Added per Bale</span>
                    <span className="tabular-nums" data-testid="text-cost-per-bale">
                      {formatDisplayUsd(m.additionalCostPerBale, 0, 2)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </fieldset>
          <DialogFooter className="gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={m.offloadMutation.isPending}
              data-testid="button-cancel"
            >
              Cancel
            </Button>
            {m.recordChanges.allowed && (
              <Button
                type="submit"
                disabled={
                  m.offloadMutation.isPending ||
                  (!m.locationId && !(m.correcting && m.correctionAction === "reverse")) ||
                  (!!m.linkedTrade && !m.canSubmitLinkedReceipt)
                }
                data-testid="button-offload"
              >
                {m.offloadMutation.isPending
                  ? "Saving..."
                  : m.correcting
                    ? m.correctionAction === "reverse"
                      ? "Reverse Linked Offload"
                      : "Save Corrected Offload"
                    : "Offload Container"}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
