// Extracted from ./FactoryWorkersDialogs.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Calculator, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { useFactoryWorkersModel } from "./useFactoryWorkersModel";
import { ViewUsd } from "@/components/ViewUsd";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { CashAccount } from "@/pages/factory/factoryworkers/types";
import { voidAsync } from "@/lib/voidAsync";

export interface FactoryWorkersModelProps {
  model: ReturnType<typeof useFactoryWorkersModel>;
}

export function FactoryWorkerEndContractDialog({
  endContractWorker,
  setEndContractWorker,
  endStep,
  endStart,
  setEndStart,
  endEnd,
  setEndEnd,
  handleCalculate,
  endCalculating,
  endResult,
  balance,
  endCashAccountId,
  setEndCashAccountId,
  cashAccounts,
  setEndStep,
  setEndResult,
  handleEndContract,
  endSubmitting,
}: {
  endContractWorker: FactoryWorkersModelProps["model"]["endContractWorker"];
  setEndContractWorker: FactoryWorkersModelProps["model"]["setEndContractWorker"];
  endStep: 1 | 2;
  endStart: string;
  setEndStart: Dispatch<SetStateAction<string>>;
  endEnd: string;
  setEndEnd: Dispatch<SetStateAction<string>>;
  handleCalculate: () => Promise<void>;
  endCalculating: boolean;
  endResult: { earned: string; paid: string; advances: string; balance: string } | null;
  balance: number;
  endCashAccountId: string;
  setEndCashAccountId: Dispatch<SetStateAction<string>>;
  cashAccounts: CashAccount[] | undefined;
  setEndStep: Dispatch<SetStateAction<1 | 2>>;
  setEndResult: Dispatch<SetStateAction<{ earned: string; paid: string; advances: string; balance: string } | null>>;
  handleEndContract: (payNow: boolean) => Promise<void>;
  endSubmitting: boolean;
}) {
  const renderViewUsd = () =>
    balance > 0 ? (
      <>
        <Button
          className="flex-1"
          onClick={voidAsync(() => handleEndContract(true))}
          disabled={endSubmitting || !endCashAccountId}
          data-testid="button-pay-now"
        >
          {endSubmitting ? "Processing..." : <ViewUsd prefix="Pay Now " value={balance} />}
        </Button>
        <Button
          variant="outline"
          className="flex-1"
          onClick={voidAsync(() => handleEndContract(false))}
          disabled={endSubmitting}
          data-testid="button-pay-later"
        >
          Pay Later — End Contract
        </Button>
      </>
    ) : (
      <SaveEndDateButton handleEndContract={handleEndContract} endSubmitting={endSubmitting} />
    );
  return (
    <Dialog
      open={endContractWorker !== null}
      onOpenChange={(open) => {
        if (!open) setEndContractWorker(null);
      }}
    >
      <DialogContent data-testid="dialog-end-contract">
        <DialogHeader>
          <DialogTitle>End Contract — {endContractWorker?.fullName}</DialogTitle>
          <DialogDescription>
            {endStep === 1
              ? "Set the period to calculate the final settlement."
              : "Review the settlement and choose how to pay."}
          </DialogDescription>
        </DialogHeader>

        {endStep === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs" htmlFor="input-end-start">
                  Period Start
                </Label>
                <Input
                  id="input-end-start"
                  type="date"
                  value={endStart}
                  onChange={(e) => setEndStart(e.target.value)}
                  data-testid="input-end-start"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs" htmlFor="input-end-end">
                  Period End
                </Label>
                <Input
                  id="input-end-end"
                  type="date"
                  value={endEnd}
                  onChange={(e) => setEndEnd(e.target.value)}
                  data-testid="input-end-end"
                />
              </div>
            </div>
            <Button
              onClick={voidAsync(handleCalculate)}
              disabled={endCalculating || !endStart || !endEnd}
              className="w-full"
              data-testid="button-calculate-settlement"
            >
              <Calculator className="h-4 w-4 me-2" />
              {endCalculating ? "Calculating..." : "Calculate Settlement"}
            </Button>
          </div>
        )}

        {endStep === 2 && endResult && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md border p-3 text-center">
                <p className="text-xs text-muted-foreground mb-1">Earned</p>
                <p className="font-semibold text-sm" data-testid="text-settlement-earned">
                  <ViewUsd value={parseFloat(endResult.earned)} />
                </p>
              </div>
              <div className="rounded-md border p-3 text-center">
                <p className="text-xs text-muted-foreground mb-1">Already Paid</p>
                <p className="font-semibold text-sm" data-testid="text-settlement-paid">
                  <ViewUsd value={parseFloat(endResult.paid)} />
                </p>
              </div>
              <div
                className={`rounded-md border p-3 text-center ${parseFloat(endResult.advances) > 0 ? "border-warning-soft-border bg-warning-soft" : ""}`}
              >
                <p className="text-xs text-muted-foreground mb-1">Advances</p>
                <p className="font-semibold text-sm" data-testid="text-settlement-advances">
                  <ViewUsd value={parseFloat(endResult.advances)} />
                </p>
              </div>
              <div
                className={`rounded-md border p-3 text-center ${balance > 0 ? "border-warning-soft-border bg-warning-soft" : "border-success-soft-border bg-success-soft"}`}
              >
                <p className="text-xs text-muted-foreground mb-1">Balance Owed</p>
                <p className="font-semibold text-sm" data-testid="text-settlement-balance">
                  <ViewUsd value={balance} />
                </p>
              </div>
            </div>

            {balance > 0 && (
              <div className="space-y-1">
                <Label className="text-xs">Cash Account (for Pay Now)</Label>
                <UnifiedAccountPicker
                  value={endCashAccountId}
                  onChange={setEndCashAccountId}
                  options={(cashAccounts ?? []).map((account) => ({ value: String(account.id), name: account.name }))}
                  placeholder="Select cash account"
                  testId="select-end-cash-account"
                />
              </div>
            )}
            <div className="flex gap-2 flex-wrap">
              <Button
                aria-label="Back"
                variant="outline"
                size="icon"
                onClick={() => {
                  setEndStep(1);
                  setEndResult(null);
                }}
                data-testid="button-back-step"
              >
                <X className="h-4 w-4" />
              </Button>
              {renderViewUsd()}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SaveEndDateButton({
  handleEndContract,
  endSubmitting,
}: Pick<Parameters<typeof FactoryWorkerEndContractDialog>[0], "handleEndContract" | "endSubmitting">) {
  return (
    <Button
      className="flex-1"
      onClick={voidAsync(() => handleEndContract(false))}
      disabled={endSubmitting}
      data-testid="button-end-contract-confirm"
    >
      {endSubmitting ? "Processing..." : "End Contract"}
    </Button>
  );
}
