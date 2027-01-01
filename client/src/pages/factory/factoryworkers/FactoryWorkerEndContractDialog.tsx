// Extracted from ./FactoryWorkersDialogs.tsx
import { Calculator, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { useFactoryWorkersModel } from "./useFactoryWorkersModel";
import { ViewUsd } from "@/components/ViewUsd";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { CashAccount } from "@/pages/factory/factoryworkers/types";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, type factoryStaffText } from "@/i18n/catalog/factory-staff";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormAccountField } from "@/components/form-dialog/FormAccountField";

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
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const renderViewUsd = () =>
    balance > 0 ? (
      <>
        <Button
          type="button"
          className="flex-1"
          onClick={voidAsync(() => handleEndContract(true))}
          disabled={endSubmitting || !endCashAccountId}
          data-testid="button-pay-now"
        >
          {payNowLabel(t, endSubmitting, balance)}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          onClick={voidAsync(() => handleEndContract(false))}
          disabled={endSubmitting}
          data-testid="button-pay-later"
        >
          {t("factory-staff.payLaterEndContract")}
        </Button>
      </>
    ) : (
      <SaveEndDateButton handleEndContract={handleEndContract} endSubmitting={endSubmitting} />
    );
  const form = useLinkedDialogForm({ endStart, endEnd, cashAccountId: endCashAccountId });
  return (
    <FormDialog
      open={endContractWorker !== null}
      onOpenChange={(open) => {
        if (!open) setEndContractWorker(null);
      }}
      form={form}
      title={tNode("factory-staff.endContract", { fullName: endContractWorker?.fullName })}
      description={endStep === 1 ? t("factory-staff.setThePeriodTo") : t("factory-staff.reviewTheSettlementAnd")}
      onSubmit={() => undefined}
      submit={{ hidden: true }}
      cancel={{ hidden: true }}
      contentTestId="dialog-end-contract"
    >
      {endStep === 1 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
            <FormTextField
              control={form.control}
              name="endStart"
              label={t("factory-staff.periodStart")}
              onValueChange={setEndStart}
              inputProps={{ type: "date" }}
              testId="input-end-start"
            />
            <FormTextField
              control={form.control}
              name="endEnd"
              label={t("factory-staff.periodEnd")}
              onValueChange={setEndEnd}
              inputProps={{ type: "date" }}
              testId="input-end-end"
            />
          </div>
          <Button
            type="button"
            onClick={voidAsync(handleCalculate)}
            disabled={endCalculating || !endStart || !endEnd}
            className="w-full"
            data-testid="button-calculate-settlement"
          >
            <Calculator className="h-4 w-4 me-2" />
            {endCalculating ? t("factory-staff.calculating") : t("factory-staff.calculateSettlement")}
          </Button>
        </div>
      )}

      {endStep === 2 && endResult && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-md border p-3 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.earned")}</p>
              <p className="font-semibold text-sm" data-testid="text-settlement-earned">
                <ViewUsd value={parseFloat(endResult.earned)} />
              </p>
            </div>
            <div className="rounded-md border p-3 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.alreadyPaid")}</p>
              <p className="font-semibold text-sm" data-testid="text-settlement-paid">
                <ViewUsd value={parseFloat(endResult.paid)} />
              </p>
            </div>
            <div
              className={`rounded-md border p-3 text-center ${parseFloat(endResult.advances) > 0 ? "border-warning-soft-border bg-warning-soft" : ""}`}
            >
              <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.advances")}</p>
              <p className="font-semibold text-sm" data-testid="text-settlement-advances">
                <ViewUsd value={parseFloat(endResult.advances)} />
              </p>
            </div>
            <div
              className={`rounded-md border p-3 text-center ${balance > 0 ? "border-warning-soft-border bg-warning-soft" : "border-success-soft-border bg-success-soft"}`}
            >
              <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.balanceOwed")}</p>
              <p className="font-semibold text-sm" data-testid="text-settlement-balance">
                <ViewUsd value={balance} />
              </p>
            </div>
          </div>

          {balance > 0 && (
            <FormAccountField
              control={form.control}
              name="cashAccountId"
              label={t("factory-staff.cashAccountForPay")}
              options={(cashAccounts ?? []).map((account) => ({ value: String(account.id), name: account.name }))}
              placeholder={t("factory-staff.selectCashAccount")}
              testId="select-end-cash-account"
              onValueChange={setEndCashAccountId}
            />
          )}
          <div className="flex gap-2 flex-wrap">
            <Button
              type="button"
              aria-label={t("factory-staff.back")}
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
    </FormDialog>
  );
}

function SaveEndDateButton({
  handleEndContract,
  endSubmitting,
}: Pick<Parameters<typeof FactoryWorkerEndContractDialog>[0], "handleEndContract" | "endSubmitting">) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Button
      type="button"
      className="flex-1"
      onClick={voidAsync(() => handleEndContract(false))}
      isLoading={endSubmitting && t("factory-staff.processing")}
      data-testid="button-end-contract-confirm"
    >
      {t("factory-staff.endContract2")}
    </Button>
  );
}

function payNowLabel(t: typeof factoryStaffText, busy: boolean, balance: number) {
  return busy ? t("factory-staff.processing") : <ViewUsd prefix={`${t("factory-staff.payNow2")} `} value={balance} />;
}
