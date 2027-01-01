import { Banknote } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { exportWeeklyBonusPaymentsExcel } from "./weeklyBonusPaymentsExcel";
import {
  usd,
  useProductionTargetWeeklyBonusPaymentsPanelState,
} from "./useProductionTargetWeeklyBonusPaymentsPanelState";
import { ProductionTargetWeeklyBonusPaymentsForm } from "./ProductionTargetWeeklyBonusPaymentsForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";

/** Phase 15 financial surface: one immutable approved worker/week per cash payment. */
export function ProductionTargetWeeklyBonusPaymentsPanel(props: { initialDate: string }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const {
    accountError,
    accountId,
    allSelected,
    audit,
    canPay,
    cashAccounts,
    chosen,
    confirmOpen,
    data,
    end,
    error,
    exporting,
    isLoading,
    payable,
    payment,
    paymentDate,
    reconcile,
    recordChanges,
    reversal,
    reversalDate,
    reverseRow,
    rows,
    selected,
    setAccountId,
    setAudit,
    setConfirmOpen,
    setEnd,
    setExporting,
    setPaymentDate,
    setReversalDate,
    setReverseRow,
    setSelected,
    setStart,
    start,
    toast,
    total,
    valid,
  } = useProductionTargetWeeklyBonusPaymentsPanelState(props);
  async function download() {
    if (!data || !rows.length) return;
    setExporting(true);
    try {
      await exportWeeklyBonusPaymentsExcel(rows, start, end);
      toast({ title: t("factory-production.weeklyBonusExcelExported") });
    } catch (error) {
      toast({
        title: t("factory-production.excelExportFailed"),
        description: (error as Error).message,
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  }
  return (
    <Card className="overflow-hidden shadow-none" data-testid="production-weekly-bonus-payments">
      <WeeklyFlatBonusPaymentsCardHeader />
      <ProductionTargetWeeklyBonusPaymentsForm
        start={start}
        setStart={setStart}
        setSelected={setSelected}
        setAudit={setAudit}
        end={end}
        setEnd={setEnd}
        paymentDate={paymentDate}
        setPaymentDate={setPaymentDate}
        cashAccounts={cashAccounts}
        accountId={accountId}
        setAccountId={setAccountId}
        valid={valid}
        error={error}
        accountError={accountError}
        payable={payable}
        allSelected={allSelected}
        chosen={chosen}
        total={total}
        data={data}
        rows={rows}
        exporting={exporting}
        download={download}
        reconcile={reconcile}
        recordChanges={recordChanges}
        canPay={canPay}
        payment={payment}
        setConfirmOpen={setConfirmOpen}
        isLoading={isLoading}
        selected={selected}
        setReversalDate={setReversalDate}
        setReverseRow={setReverseRow}
        audit={audit}
      />
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("factory-production.confirmWeeklyFlatBonus")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tNode("factory-production.payApprovedWorkerWeek", { count: chosen.length, usd: usd(total) })}{" "}
              {cashAccounts.find((a) => String(a.id) === accountId)?.name ?? t("factory-production.selectedAccount")}{" "}
              {tNode("factory-production.onEachPaymentCreates", { paymentDate })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border p-3 text-sm">
            <p className="font-semibold">{t("factory-production.approvedWeeklyCalculation")}</p>
            {chosen.map((r) => (
              <div key={String(r.reviewId)} className="border-t pt-2">
                <p className="font-medium">
                  {r.workerName} · {r.weekStart} – {r.weekEnd}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tNode("factory-production.weeklyTargetCreditedExtra", {
                    targetBales: r.targetBales,
                    creditedBales: r.creditedBales,
                    extraBales: r.extraBales,
                  })}
                </p>
                <p className="text-xs text-muted-foreground">
                  {(r.snapshot?.categories ?? []).map((c) => c.categoryLabel + " " + c.creditedBales).join(" · ")}
                </p>
                <p className="font-semibold">
                  {tNode("factory-production.approvedFixedWeeklyBonus", { usd: usd(r.approvedAmount) })}
                </p>
              </div>
            ))}
          </div>
          <label className="space-y-1 text-sm">
            {t("factory-production.payFromCashBank")}
            <UnifiedAccountPicker
              options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
              value={accountId}
              onChange={setAccountId}
              placeholder={t("factory-production.choosePayingAccount")}
              ariaLabel={t("factory-production.confirmWeeklyBonusPaying")}
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={payment.isPending}>{t("factory-production.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={!canPay || payment.isPending}
              onClick={(e) => {
                e.preventDefault();
                payment.mutate();
              }}
            >
              {payment.isPending ? t("factory-production.posting") : t("factory-production.approvePaymentPay")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <WeeklyBonusReversalDialog
        reverseRow={reverseRow}
        setReverseRow={setReverseRow}
        reversal={reversal}
        reversalDate={reversalDate}
      />
    </Card>
  );
}

const reversalSchema = z.object({ reversalDate: requiredText() });

/** Opening the row's "reverse" sets the date to today. */
function WeeklyBonusReversalDialog({
  reverseRow,
  setReverseRow,
  reversal,
  reversalDate,
}: Pick<
  ReturnType<typeof useProductionTargetWeeklyBonusPaymentsPanelState>,
  "reverseRow" | "setReverseRow" | "reversal" | "reversalDate"
>) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const form = useFormDialogForm(reversalSchema, { reversalDate });
  return (
    <FormDialog
      open={reverseRow !== null}
      onOpenChange={(open) => !open && setReverseRow(null)}
      form={form}
      title={t("factory-production.reverseWeeklyBonusPayment")}
      description={t("factory-production.createsAReversingReceipt")}
      resetValues={{ reversalDate }}
      onSubmit={(values) => reversal.mutateAsync(values.reversalDate)}
      pending={reversal.isPending}
      submit={{
        variant: "destructive",
        label: t("factory-production.confirmReversal2"),
        pendingLabel: t("factory-production.reversing"),
      }}
      cancel={{ label: t("factory-production.cancel") }}
      otherErrors="caller"
    >
      <p className="text-sm">
        {reverseRow?.workerName} · {reverseRow?.weekStart} · {usd(reverseRow?.approvedAmount ?? "0")}
      </p>
      <FormTextField
        control={form.control}
        name="reversalDate"
        label={t("factory-production.reversalDate")}
        inputProps={{ type: "date" }}
      />
    </FormDialog>
  );
}

function WeeklyFlatBonusPaymentsCardHeader() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <CardHeader className="border-b bg-muted/20">
      <CardTitle className="flex items-center gap-2 text-lg">
        <Banknote className="h-5 w-5 text-primary" /> {t("factory-production.weeklyFlatBonusPayments")}
      </CardTitle>
      <p className="text-sm text-muted-foreground">{t("factory-production.payApprovedWeeklyFlat")}</p>
    </CardHeader>
  );
}
