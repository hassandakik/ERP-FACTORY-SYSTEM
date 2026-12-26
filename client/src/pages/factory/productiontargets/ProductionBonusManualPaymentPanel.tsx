import { ErrorText } from "@/components/error-help/ErrorText";
import { Banknote, CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { useProductionBonusManualPaymentPanelState, type Props } from "./useProductionBonusManualPaymentPanelState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";
export type { ManualBonusPayment, ManualBonusHistory } from "./useProductionBonusManualPaymentPanelState";

const money = (amount: number | string) =>
  Number(amount).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** Optional manually agreed payout; it does not change the earned bonus calculation. */
export function ProductionBonusManualPaymentPanel({ rosterDate, workers, selected, amounts, onReset }: Props) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const {
    recordChanges,
    accountId,
    setAccountId,
    paymentDate,
    setPaymentDate,
    setConfirmOpen,
    confirmOpen,
    setReverseRow,
    reverseRow,
    weekStart,
    accountError,
    historyError,
    history,
    accounts,
    chosen,
    allValid,
    total,
    canReview,
    hasExisting,
    post,
    reverse,
  } = useProductionBonusManualPaymentPanelState({ rosterDate, workers, selected, amounts, onReset });
  return (
    <Card className="border-primary/20 bg-card" data-testid="manual-production-bonus-pay">
      <CardContent className="space-y-4 p-4">
        <PayTheAmountYouSection />
        <div className="flex flex-wrap gap-4 rounded-lg border bg-muted/25 p-3 text-sm">
          <span>{tNode("factory-production.selected", { count: <strong>{chosen.length}</strong> })}</span>
          <span className="font-semibold tabular-nums">
            {tNode("factory-production.toPay", { money: money(total) })}
          </span>
          <span className="text-muted-foreground">{tNode("factory-production.productionWeek", { weekStart })}</span>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            {t("factory-production.payFromUsdCash")}
            <UnifiedAccountPicker
              options={accounts.map((account) => ({ value: String(account.id), name: account.name }))}
              value={accountId}
              onChange={setAccountId}
              placeholder={t("factory-production.selectPayingAccount")}
              ariaLabel={t("factory-production.manualBonusPayingAccount")}
              className="w-full sm:w-[245px]"
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            {t("factory-production.paymentDate")}
            <Input
              className="w-full sm:w-[170px]"
              type="date"
              aria-label={t("factory-production.manualBonusPaymentDate")}
              value={paymentDate}
              onChange={(event) => setPaymentDate(event.target.value)}
            />
          </label>
          {recordChanges.allowed && (
            <Button disabled={!canReview || hasExisting || post.isPending} onClick={() => setConfirmOpen(true)}>
              <CheckCircle2 className="me-2 h-4 w-4" />{" "}
              {tNode("factory-production.reviewAndPay", { money: money(total) })}
            </Button>
          )}
        </div>
        {!!chosen.length && !allValid && (
          <p role="alert" className="text-xs text-warning-soft-foreground">
            {t("factory-production.enterAPositiveUsd")}
          </p>
        )}
        {hasExisting && (
          <ErrorText role="alert" className="text-xs text-destructive">
            {t("factory-production.aSelectedWorkerWas")}
          </ErrorText>
        )}
        {accountError && (
          <ErrorText role="alert" className="text-xs text-destructive">
            {(accountError as Error).message}
          </ErrorText>
        )}
        {historyError && (
          <ErrorText role="alert" className="text-xs text-destructive">
            {(historyError as Error).message}
          </ErrorText>
        )}
        <details className="hidden rounded-lg border" data-testid="manual-production-bonus-history">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
            {tNode("factory-production.manualPaymentHistory", { count: history?.payments.length ?? 0 })}
          </summary>
          <div className="max-h-64 space-y-2 overflow-y-auto border-t p-3">
            {!history?.payments.length && (
              <p className="text-xs text-muted-foreground">{t("factory-production.noManualBonusPayments")}</p>
            )}
            {history?.payments.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-2 text-sm"
              >
                <div>
                  <strong dir="auto">{item.workerName}</strong>
                  <p className="text-xs text-muted-foreground">
                    {tNode("factory-production.voucher", {
                      money: money(item.amount),
                      paymentDate: item.paymentDate,
                      voucherId: item.voucherId,
                      value: item.status === "REVERSED" && ` ${t("factory-production.reversed")}`,
                    })}
                  </p>
                </div>
                {recordChanges.allowed && item.status === "POSTED" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setReverseRow(item);
                    }}
                  >
                    <RotateCcw className="me-1.5 h-3.5 w-3.5" /> {t("factory-production.reverse")}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </details>
      </CardContent>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("factory-production.confirmManualBonusPayment")}</DialogTitle>
            <DialogDescription>{t("factory-production.thisImmediatelyPostsA")}</DialogDescription>
          </DialogHeader>
          <div className="max-h-64 space-y-2 overflow-y-auto">
            {chosen.map((item) => (
              <div key={item.workerId} className="flex justify-between gap-3 border-b py-2 text-sm">
                <span dir="auto">{item.workerName}</span>
                <strong className="tabular-nums">{money(item.amount)}</strong>
              </div>
            ))}
          </div>
          <div className="flex justify-between font-bold">
            <span>{t("factory-production.total")}</span>
            <span>{money(total)}</span>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              {t("factory-production.cancel")}
            </Button>
            <Button disabled={!canReview || hasExisting || post.isPending} onClick={() => post.mutate()}>
              {post.isPending && <Loader2 className="me-1.5 h-4 w-4 animate-spin" />}{" "}
              {t("factory-production.postPayment")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {renderReversalDialog({ reverseRow, setReverseRow, reverse, paymentDate })}
    </Card>
  );
}

function PayTheAmountYouSection() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="flex items-center gap-2">
      <Banknote className="h-5 w-5 text-primary" />
      <div>
        <h3 className="font-semibold">{t("factory-production.payTheAmountYou")}</h3>
        <p className="text-xs text-muted-foreground">{t("factory-production.selectAWorkerS")}</p>
      </div>
    </div>
  );
}

function renderReversalDialog({
  reverseRow,
  setReverseRow,
  reverse,
  paymentDate,
}: Pick<
  ReturnType<typeof useProductionBonusManualPaymentPanelState>,
  "reverseRow" | "setReverseRow" | "reverse" | "paymentDate"
>) {
  return (
    <Dialog
      open={Boolean(reverseRow)}
      onOpenChange={(open) => {
        if (!open) setReverseRow(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <FactoryProductionMessage k="factory-production.reverseManualWorkerBonus" />
          </DialogTitle>
          <DialogDescription>
            <FactoryProductionMessage
              k="factory-production.postAReversingReceipt"
              params={{ workerName: reverseRow?.workerName, money: money(reverseRow?.amount ?? 0) }}
            />
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setReverseRow(null)}>
            <FactoryProductionMessage k="factory-production.cancel" />
          </Button>
          <Button
            variant="destructive"
            disabled={!reverseRow || reverse.isPending || Boolean(reverseRow && paymentDate < reverseRow.paymentDate)}
            onClick={() => reverse.mutate()}
          >
            <FactoryProductionMessage k="factory-production.confirmReversal" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
