import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { formatFixed } from "@/lib/format";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
/**
 * EndContractDialog — extracted from FactoryWorkerDetail.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useFactoryWorkerDetailModel } from "../../factoryworkerdetail/useFactoryWorkerDetailModel";

type FactoryWorkerDetailModel = ReturnType<typeof useFactoryWorkerDetailModel>;
import { UserX, Calculator, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function EndContractDialog({
  cashAccounts,
  endCalculating,
  endCashAccountId,
  endEnd,
  endOpen,
  endResult,
  endStart,
  endStep,
  endSubmitting,
  handleCalculate,
  handleEndContract,
  handleSkipAndEnd,
  payrollBalance,
  setEndCashAccountId,
  setEndEnd,
  setEndOpen,
  setEndResult,
  setEndStart,
  setEndStep,
  worker,
}: {
  cashAccounts: FactoryWorkerDetailModel["cashAccounts"];
  endCalculating: FactoryWorkerDetailModel["endCalculating"];
  endCashAccountId: FactoryWorkerDetailModel["endCashAccountId"];
  endEnd: FactoryWorkerDetailModel["endEnd"];
  endOpen: FactoryWorkerDetailModel["endOpen"];
  endResult: FactoryWorkerDetailModel["endResult"];
  endStart: FactoryWorkerDetailModel["endStart"];
  endStep: FactoryWorkerDetailModel["endStep"];
  endSubmitting: FactoryWorkerDetailModel["endSubmitting"];
  handleCalculate: FactoryWorkerDetailModel["handleCalculate"];
  handleEndContract: FactoryWorkerDetailModel["handleEndContract"];
  handleSkipAndEnd: FactoryWorkerDetailModel["handleSkipAndEnd"];
  payrollBalance: FactoryWorkerDetailModel["payrollBalance"];
  setEndCashAccountId: FactoryWorkerDetailModel["setEndCashAccountId"];
  setEndEnd: FactoryWorkerDetailModel["setEndEnd"];
  setEndOpen: FactoryWorkerDetailModel["setEndOpen"];
  setEndResult: FactoryWorkerDetailModel["setEndResult"];
  setEndStart: FactoryWorkerDetailModel["setEndStart"];
  setEndStep: FactoryWorkerDetailModel["setEndStep"];
  worker: FactoryWorkerDetailModel["worker"];
}) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  if (!worker) return null;

  const renderButton = (activeEndResult: NonNullable<typeof endResult>) =>
    payrollBalance > 0 ? (
      <>
        <Button
          className="flex-1"
          onClick={voidAsync(() => handleEndContract(true))}
          disabled={endSubmitting || !endCashAccountId}
          data-testid="button-pay-now"
        >
          {endSubmitting
            ? t("factory-staff.processing")
            : t("factory-staff.payNow", { fmtNum: String(formatFixed(activeEndResult.balance)) })}
        </Button>
        <Button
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
      <Button
        className="flex-1"
        onClick={voidAsync(() => handleEndContract(false))}
        disabled={endSubmitting}
        data-testid="button-end-confirm"
      >
        {endSubmitting ? t("factory-staff.processing") : t("factory-staff.endContract2")}
      </Button>
    );
  return (
    <Dialog
      open={endOpen}
      onOpenChange={(open) => {
        if (!open) setEndOpen(false);
      }}
    >
      <DialogContent data-testid="dialog-end-contract">
        <DialogHeader>
          <DialogTitle>{tNode("factory-staff.endContract", { fullName: worker.fullName })}</DialogTitle>
          <DialogDescription>
            {endStep === 1 ? t("factory-staff.setTheSettlementPeriod") : t("factory-staff.reviewTheSettlementAnd2")}
          </DialogDescription>
        </DialogHeader>

        {endStep === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs" htmlFor="end-contract-start">
                  {t("factory-staff.periodStart")}
                </Label>
                <Input
                  id="end-contract-start"
                  type="date"
                  value={endStart}
                  onChange={(e) => setEndStart(e.target.value)}
                  data-testid="input-end-start"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs" htmlFor="end-contract-end">
                  {t("factory-staff.periodEnd")}
                </Label>
                <Input
                  id="end-contract-end"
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
              data-testid="button-calculate"
            >
              <Calculator className="h-4 w-4 me-2" />
              {endCalculating ? t("factory-staff.calculating") : t("factory-staff.calculateSettlement")}
            </Button>
            <OrDivider />
            <Button
              variant="outline"
              onClick={voidAsync(handleSkipAndEnd)}
              disabled={endSubmitting}
              className="w-full text-muted-foreground"
              data-testid="button-skip-end-contract"
            >
              <UserX className="h-4 w-4 me-2" />
              {endSubmitting ? t("factory-staff.ending") : t("factory-staff.endContractWithoutPayment")}
            </Button>
            <p className="text-xs text-muted-foreground text-center">
              {t("factory-staff.immediatelyDeactivatesTheWorke")}
            </p>
          </div>
        )}
        {endStep === 2 && endResult && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <EarnedSection endResult={endResult} />
              <div className="rounded-md border p-3 text-center">
                <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.alreadyPaid")}</p>
                <p className="font-semibold text-sm" data-testid="text-paid">
                  {formatUsdOrZero(endResult.paid)}
                </p>
              </div>
              <div
                className={`rounded-md border p-3 text-center ${parseFloat(endResult.advances) > 0 ? "border-warning-soft-border bg-warning-soft" : ""}`}
              >
                <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.advances")}</p>
                <p className="font-semibold text-sm" data-testid="text-advances">
                  {formatUsdOrZero(endResult.advances)}
                </p>
              </div>
              <div
                className={`rounded-md border p-3 text-center ${payrollBalance > 0 ? "border-warning-soft-border bg-warning-soft" : "border-success-soft-border bg-success-soft"}`}
              >
                <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.balance")}</p>
                <p className="font-semibold text-sm" data-testid="text-balance">
                  {formatUsdOrZero(endResult.balance)}
                </p>
              </div>
            </div>
            {payrollBalance > 0 && (
              <div className="space-y-1">
                <Label className="text-xs">{t("factory-staff.cashAccountPayNow")}</Label>
                <UnifiedAccountPicker
                  options={(cashAccounts ?? []).map((a) => ({ value: String(a.id), name: a.name }))}
                  value={endCashAccountId}
                  onChange={setEndCashAccountId}
                  placeholder={t("factory-staff.selectAccount2")}
                  testId={"select-cash-account"}
                />
              </div>
            )}
            <div className="flex gap-2 flex-wrap">
              <Button
                aria-label={t("factory-staff.back")}
                variant="outline"
                size="icon"
                onClick={() => {
                  setEndStep(1);
                  setEndResult(null);
                }}
              >
                <X className="h-4 w-4" />
              </Button>
              {renderButton(endResult)}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function OrDivider() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="relative">
      <div className="absolute inset-0 flex items-center">
        <span className="w-full border-t" />
      </div>
      <div className="relative flex justify-center text-xs uppercase">
        <span className="bg-background px-2 text-muted-foreground">{t("factory-staff.or")}</span>
      </div>
    </div>
  );
}

function EarnedSection({ endResult }: { endResult: NonNullable<FactoryWorkerDetailModel["endResult"]> }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="rounded-md border p-3 text-center">
      <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.earned")}</p>
      <p className="font-semibold text-sm" data-testid="text-earned">
        {formatUsdOrZero(endResult.earned)}
      </p>
    </div>
  );
}
