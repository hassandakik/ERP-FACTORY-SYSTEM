// Extracted from ./SupplierPaymentFxDialogs.tsx
import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";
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
import { ArrowRightLeft, Globe } from "lucide-react";
import { SupplierWithBalance } from "./factorySupplierTypes";
import type { FxConversionForm } from "@/pages/factory/factory-suppliers/useFactorySuppliersModelTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

type FactorySuppliersModel = ReturnType<typeof useFactorySuppliersModel>;

export interface SupplierPaymentFxDialogsProps {
  paymentDialogSupplier: SupplierWithBalance | null;
  setPaymentDialogSupplier: (val: SupplierWithBalance | null) => void;
  paymentForm: FactorySuppliersModel["paymentForm"];
  setPaymentForm: FactorySuppliersModel["setPaymentForm"];
  allSuppliers: SupplierWithBalance[];
  ledgerAccounts: FactorySuppliersModel["ledgerAccounts"];
  paymentMutation: FactorySuppliersModel["paymentMutation"];
  formatNum: (val: string) => string;

  fxConversionOpen: boolean;
  setFxConversionOpen: (val: boolean) => void;
  fxConversionForm: FactorySuppliersModel["fxConversionForm"];
  setFxConversionForm: FactorySuppliersModel["setFxConversionForm"];
  fxSourceType: "supplier" | "commission" | "both";
  setFxSourceType: (val: "supplier" | "commission" | "both") => void;
  fxConversionMutation: FactorySuppliersModel["fxConversionMutation"];
  wrapAdminAction: (fn: () => void, title: string) => void;
}

export function SupplierFxConversionDialog({
  fxConversionOpen,
  setFxConversionOpen,
  fxConversionForm,
  fxSourceType,
  setFxSourceType,
  setFxConversionForm,
  wrapAdminAction,
  fxConversionMutation,
}: {
  fxConversionOpen: boolean;
  setFxConversionOpen: (val: boolean) => void;
  fxConversionForm: FxConversionForm;
  fxSourceType: "supplier" | "commission" | "both";
  setFxSourceType: (val: "supplier" | "commission" | "both") => void;
  setFxConversionForm: Dispatch<SetStateAction<FxConversionForm>>;
  wrapAdminAction: (fn: () => void, title: string) => void;
  fxConversionMutation: SupplierPaymentFxDialogsProps["fxConversionMutation"];
}) {
  return (
    <Dialog
      open={fxConversionOpen}
      onOpenChange={(open) => {
        if (!open) setFxConversionOpen(false);
      }}
    >
      <DialogContent className="max-w-md">
        {(() => {
          const isSelf = fxConversionForm.toSupplierId === fxConversionForm.fromSupplierId;
          const renderDialogDescription = () => (
            <FxConversionDescription fxConversionForm={fxConversionForm} isSelf={isSelf} />
          );
          return (
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4" />
                {fxConversionForm.selectedCurrency === "USD"
                  ? parseFloat(fxConversionForm.commissionBalance || "0") > 0
                    ? isSelf
                      ? "Settle Commission"
                      : "Transfer Commission to Broker"
                    : isSelf
                      ? "Settle Freight"
                      : "Transfer Freight to Broker"
                  : isSelf
                    ? `Settle ${fxConversionForm.selectedCurrency} → USD`
                    : `Settle ${fxConversionForm.selectedCurrency} to Broker`}
              </DialogTitle>
              {renderDialogDescription()}
            </DialogHeader>
          );
        })()}
        <div className="space-y-4">
          <div>
            <Label className="text-xs text-muted-foreground mb-1 block">Settlement Source</Label>
            <div className="flex gap-2">
              {(["supplier", "commission", "both"] as const).map((t) => {
                const labels: Record<string, string> = {
                  supplier: "Supplier Balance",
                  commission: "Commission",
                  both: "Both",
                };
                const getAvail = (src: string) => {
                  const s = parseFloat(fxConversionForm.supplierBalance || "0");
                  const c = parseFloat(fxConversionForm.commissionBalance || "0");
                  if (src === "supplier") return s.toFixed(2);
                  if (src === "commission") return c.toFixed(2);
                  return (s + c).toFixed(2);
                };
                return (
                  <Button
                    key={t}
                    type="button"
                    variant={fxSourceType === t ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      setFxSourceType(t);
                      const newAvail = getAvail(t);
                      setFxConversionForm((prev) => ({ ...prev, availableBalance: newAvail, amount: newAvail }));
                    }}
                    data-testid={`fx-source-${t}`}
                  >
                    {labels[t]}
                  </Button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center gap-2 p-3 rounded-md bg-muted/50">
            <Globe className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-sm font-medium">{fxConversionForm.selectedCurrency} balance being settled</span>
          </div>
          <div>
            <Label htmlFor="factory-supplier-fxconversion-1">Amount ({fxConversionForm.selectedCurrency})</Label>
            <NumericInput
              id="factory-supplier-fxconversion-1"
              step="any"
              min="0"
              placeholder="0.00"
              value={fxConversionForm.amount}
              onChange={(e) => setFxConversionForm((prev) => ({ ...prev, amount: e.target.value }))}
              data-testid="input-fx-amount"
            />
          </div>

          {fxConversionForm.selectedCurrency === "USD" ? (
            <FxConversionDirection />
          ) : (
            <div>
              <Label htmlFor="factory-supplier-fxconversion-2">
                Exchange Rate (USD per 1 {fxConversionForm.selectedCurrency})
              </Label>
              <NumericInput
                id="factory-supplier-fxconversion-2"
                step="any"
                min="0"
                placeholder={`e.g. 1.10 (USD per 1 ${fxConversionForm.selectedCurrency})`}
                value={fxConversionForm.fxRateToUsd}
                onChange={(e) => setFxConversionForm((prev) => ({ ...prev, fxRateToUsd: e.target.value }))}
                data-testid="input-fx-rate"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="factory-supplier-fxconversion-3">Entry Date</Label>
              <Input
                id="factory-supplier-fxconversion-3"
                type="date"
                value={fxConversionForm.date}
                onChange={(e) => setFxConversionForm((prev) => ({ ...prev, date: e.target.value }))}
                data-testid="input-fx-date"
              />
            </div>
          </div>

          <div>
            <Label htmlFor="factory-supplier-fxconversion-4">Notes</Label>
            <Input
              id="factory-supplier-fxconversion-4"
              placeholder="Conversion note"
              value={fxConversionForm.notes}
              onChange={(e) => setFxConversionForm((prev) => ({ ...prev, notes: e.target.value }))}
              data-testid="input-fx-notes"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setFxConversionOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={() =>
              wrapAdminAction(() => {
                fxConversionMutation.mutate({
                  ...fxConversionForm,
                  sourceType: fxSourceType,
                });
              }, "Record FX Conversion")
            }
            disabled={
              !fxConversionForm.amount ||
              !fxConversionForm.fxRateToUsd ||
              parseFloat(fxConversionForm.amount) <= 0 ||
              parseFloat(fxConversionForm.fxRateToUsd) <= 0 ||
              fxConversionMutation.isPending
            }
            data-testid="button-submit-fx-conversion"
          >
            {fxConversionMutation.isPending
              ? "Recording..."
              : fxConversionForm.selectedCurrency === "USD"
                ? "Record Transfer"
                : "Record Settlement"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FxConversionDirection() {
  return (
    <div className="flex items-center gap-2 p-3 rounded-md bg-muted/50 text-sm text-muted-foreground">
      <span>
        Rate: <span className="font-medium text-foreground">1 USD = 1 USD</span> (direct transfer, no FX conversion)
      </span>
    </div>
  );
}

function FxConversionDescription({
  fxConversionForm,
  isSelf,
}: {
  fxConversionForm: FxConversionForm;
  isSelf: boolean;
}) {
  return (
    <DialogDescription>
      {fxConversionForm.selectedCurrency === "USD"
        ? parseFloat(fxConversionForm.commissionBalance || "0") > 0
          ? isSelf
            ? "Direct settlement: records this USD commission as settled. Not a voucher payment."
            : "Direct transfer: moves this USD commission from the linked supplier to the broker at 1:1 rate. Not a voucher payment."
          : isSelf
            ? "Direct settlement: records this USD freight obligation as settled. Not a voucher payment."
            : "Direct transfer: moves this USD freight obligation from the linked supplier to the broker at 1:1 rate. Not a voucher payment."
        : isSelf
          ? "Internal settlement: records the USD amount paid to settle this supplier's foreign currency balance. Not a voucher payment."
          : "Internal settlement: records the USD cost of settling this linked supplier's foreign currency balance into the broker's pool. Not a voucher payment."}
    </DialogDescription>
  );
}
