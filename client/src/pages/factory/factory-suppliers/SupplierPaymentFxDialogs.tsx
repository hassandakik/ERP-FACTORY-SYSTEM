import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";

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
import { Label } from "@/components/ui/label";
import { Info } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatUsd } from "@/lib/moneyDisplay";
import {
  SupplierPaymentFxDialogsSection1,
  type SupplierPaymentFxDialogsProps,
} from "./SupplierPaymentFxDialogsSection1";

export function SupplierPaymentFxDialogs({
  paymentDialogSupplier,
  setPaymentDialogSupplier,
  paymentForm,
  setPaymentForm,
  allSuppliers,
  ledgerAccounts,
  paymentMutation,
  paymentAmtUsd,
  paymentBalanceUsd,
  isOverpayment,
  overpaymentUsd,
  fxConversionOpen,
  setFxConversionOpen,
  fxConversionForm,
  setFxConversionForm,
  fxSourceType,
  setFxSourceType,
  fxConversionMutation,
  wrapAdminAction,
}: SupplierPaymentFxDialogsProps) {
  return (
    <>
      <Dialog
        open={!!paymentDialogSupplier}
        onOpenChange={(open) => {
          if (!open) setPaymentDialogSupplier(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Payment</DialogTitle>
            <DialogDescription>
              {paymentDialogSupplier
                ? `Pay to: ${paymentDialogSupplier.name} — Balance: ${formatUsd(parseFloat(paymentDialogSupplier.totalValue), 2)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {paymentDialogSupplier &&
              (() => {
                const children = allSuppliers.filter((s) => s.parentId === paymentDialogSupplier.id);
                if (children.length === 0) return null;
                return (
                  <div>
                    <Label>Pay to (account)</Label>
                    <UnifiedAccountPicker
                      options={[
                        { value: String(paymentDialogSupplier.id), name: paymentDialogSupplier.name },
                        ...children.map((supplier) => ({
                          value: String(supplier.id),
                          name: supplier.name,
                        })),
                      ]}
                      value={String(paymentForm.supplierId)}
                      onChange={(value) => setPaymentForm((prev) => ({ ...prev, supplierId: parseInt(value, 10) }))}
                      placeholder="Select account"
                      testId="select-payment-target"
                      ariaLabel="Pay to supplier account"
                    />
                  </div>
                );
              })()}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Entry Date</Label>
                <Input
                  type="date"
                  value={paymentForm.date}
                  onChange={(e) => setPaymentForm((prev) => ({ ...prev, date: e.target.value }))}
                  data-testid="input-payment-date"
                />
              </div>
              <div>
                <Label>
                  Effective Date <span className="text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  type="date"
                  value={paymentForm.effectiveDate}
                  onChange={(e) => setPaymentForm((prev) => ({ ...prev, effectiveDate: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Currency</Label>
                <Select
                  value={paymentForm.currencyCode}
                  onValueChange={(v) =>
                    setPaymentForm((prev) => ({
                      ...prev,
                      currencyCode: v,
                      fxRateToUsd: v === "USD" ? "1" : prev.fxRateToUsd,
                    }))
                  }
                >
                  <SelectTrigger data-testid="select-payment-currency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USD">USD</SelectItem>
                    <SelectItem value="EUR">EUR</SelectItem>
                    <SelectItem value="GBP">GBP</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Amount ({paymentForm.currencyCode})</Label>
                <Input
                  type="number"
                  step="any"
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm((prev) => ({ ...prev, amount: e.target.value }))}
                  data-testid="input-payment-amount"
                />
              </div>
            </div>

            {paymentForm.currencyCode !== "USD" && (
              <div>
                <Label>FX Rate (Amount per 1 USD)</Label>
                <Input
                  type="number"
                  step="any"
                  value={paymentForm.fxRateToUsd}
                  onChange={(e) => setPaymentForm((prev) => ({ ...prev, fxRateToUsd: e.target.value }))}
                  data-testid="input-payment-fx-rate"
                />
                {paymentForm.amount && paymentForm.fxRateToUsd && parseFloat(paymentForm.fxRateToUsd) > 0 && (
                  <p className="text-sm font-medium mt-1.5 text-primary">
                    = $
                    {(parseFloat(paymentForm.amount) / parseFloat(paymentForm.fxRateToUsd)).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{" "}
                    USD
                  </p>
                )}
              </div>
            )}

            {isOverpayment && (
              <div className="p-3 rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/50">
                <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-semibold mb-1">
                  <Info className="h-4 w-4" />
                  Overpayment Detected
                </div>
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  Total USD payout (${paymentAmtUsd.toFixed(2)}) exceeds the current USD balance ($
                  {paymentBalanceUsd.toFixed(2)}). Remaining{" "}
                  <span className="font-bold">{formatUsd(overpaymentUsd, 2)}</span> will be recorded as a credit (CR) on
                  the supplier's statement.
                </p>
              </div>
            )}

            <div>
              <Label>Paid From Account</Label>
              <UnifiedAccountPicker
                options={(ledgerAccounts ?? []).map((account) => ({ value: String(account.id), name: account.name }))}
                value={paymentForm.paidFromAccountId}
                onChange={(v) => setPaymentForm((prev) => ({ ...prev, paidFromAccountId: v }))}
                placeholder="Select account"
                testId="select-payment-account"
              />
            </div>

            <div>
              <Label>Notes</Label>
              <Input
                value={paymentForm.notes}
                onChange={(e) => setPaymentForm((prev) => ({ ...prev, notes: e.target.value }))}
                data-testid="input-payment-notes"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaymentDialogSupplier(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => wrapAdminAction(() => paymentMutation.mutate(paymentForm), "Record Payment")}
              disabled={!paymentForm.amount || !paymentForm.paidFromAccountId || paymentMutation.isPending}
              data-testid="button-submit-payment"
            >
              {paymentMutation.isPending ? "Recording..." : "Record Payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SupplierPaymentFxDialogsSection1
        fxConversionOpen={fxConversionOpen}
        setFxConversionOpen={setFxConversionOpen}
        fxConversionForm={fxConversionForm}
        fxSourceType={fxSourceType}
        setFxSourceType={setFxSourceType}
        setFxConversionForm={setFxConversionForm}
        wrapAdminAction={wrapAdminAction}
        fxConversionMutation={fxConversionMutation}
      />
    </>
  );
}
