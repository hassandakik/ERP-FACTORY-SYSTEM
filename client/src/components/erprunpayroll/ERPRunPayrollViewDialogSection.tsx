import { useAdvanceReview } from "./useAdvanceReview";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import Decimal from "decimal.js";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { usePayrollPaymentCurrency, PayrollCurrencyControl } from "@/pages/payroll/PayrollCurrencyControl";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./ERPRunPayrollViewTabsContentSection.tsx
import { DollarSign, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";

import { useERPRunPayrollViewState } from "./ERPRunPayrollViewSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";
import { sumRows } from "@/lib/sumRows";

type PayDialogState = ReturnType<typeof useERPRunPayrollViewState>;
type PayDialogRun = NonNullable<PayDialogState["payDialogRun"]>;
type PayrollPaymentCurrency = ReturnType<typeof usePayrollPaymentCurrency>;

function hasStaleNativeRate(
  payDialogRun: PayDialogRun | null,
  hasNative: boolean,
  fxRate: PayrollPaymentCurrency["rate"]
) {
  return (
    hasNative &&
    (fxRate == null ||
      (payDialogRun?.items.some(
        (item) =>
          item.nativeSalaryZmw != null &&
          (item.salaryExchangeRate == null || !new Decimal(item.salaryExchangeRate).eq(fxRate))
      ) ??
        false))
  );
}

function payDialogNativeState(payDialogRun: PayDialogRun | null, fx: PayrollPaymentCurrency) {
  const hasNative = payDialogRun?.items.some((item) => item.nativeSalaryZmw != null) ?? false;
  const fxRate = fx.rate;
  const nativeRate = hasNative && fx.currency === "ZMW" ? fxRate : null;
  const nativeInput = nativeRate != null;
  const staleNativeRate = hasStaleNativeRate(payDialogRun, hasNative, fxRate);
  const nativeTotal =
    nativeRate != null && payDialogRun
      ? payDialogRun.items
          .reduce(
            (sum, item) => sum.plus(item.nativeNetPayZmw ?? new Decimal(item.netPay).times(nativeRate).toFixed(2)),
            new Decimal(0)
          )
          .toFixed(2)
      : null;
  return { nativeRate, nativeInput, staleNativeRate, nativeTotal };
}

function PayRunWorkerBreakdown({
  items,
  nativeRate,
  formatAmount,
  formatTransactionAmount,
}: {
  items: PayDialogRun["items"];
  nativeRate: PayrollPaymentCurrency["rate"];
  formatAmount: PayDialogState["formatAmount"];
  formatTransactionAmount: ReturnType<typeof useCurrencyContext>["formatTransactionAmount"];
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  type Item = PayDialogRun["items"][number];
  const pay = (usd: string, zmw: string | null | undefined) =>
    nativeRate != null ? (zmw ?? new Decimal(usd).times(nativeRate).toFixed(2)) : usd;
  const basePay = (it: Item) => pay(it.baseSalary, it.nativeSalaryZmw);
  const netPay = (it: Item) => pay(it.netPay, it.nativeNetPayZmw);
  const showPay = (amount: string | number) => formatTransactionAmount(amount, nativeRate != null ? "ZMW" : "USD");
  const deducted = (amount: number) => (amount > 0 ? `-${formatAmount(amount)}` : "—");
  return (
    <DataTable
      columns={[
        { id: "worker", header: uiLabel("worker"), className: "text-sm py-2", cell: (it) => it.employeeName },
        {
          id: "base",
          header: t("payroll.base"),
          align: "end",
          className: "text-sm py-2",
          cell: (it) => showPay(basePay(it)),
          total: (rows) => showPay(sumRows(rows, basePay)),
        },
        {
          id: "advancededuction",
          header: uiLabel("advanceDeduction"),
          align: "end",
          className: "text-sm py-2 text-warning-soft-foreground",
          cell: (it) => deducted(parseFloat(it.deduction)),
          total: (rows) => deducted(sumRows(rows, (it) => it.deduction)),
        },
        {
          id: "payrollDeduction",
          header: t("payroll.payrollDeduction"),
          align: "end",
          className: "text-sm py-2 text-warning-soft-foreground",
          cell: (it) => deducted(parseFloat(it.payrollDeduction || "0")),
          total: (rows) => deducted(sumRows(rows, (it) => it.payrollDeduction)),
        },
        {
          id: "netpay",
          header: uiLabel("netPay"),
          align: "end",
          className: "text-sm py-2 font-semibold",
          cell: (it) => showPay(netPay(it)),
          total: (rows) => showPay(sumRows(rows, netPay)),
        },
      ]}
      rows={items}
      rowKey={(_it, idx) => idx}
      maxHeight="14rem"
    />
  );
}

export function ERPRunPayrollViewDialogSection({
  cashAccounts,
  formatAmount,
  payAccountId,
  payDialogRun,
  payRunMutation,
  setPayAccountId,
  setPayDialogRun,
}: Pick<
  ReturnType<typeof useERPRunPayrollViewState>,
  | "cashAccounts"
  | "formatAmount"
  | "payAccountId"
  | "payDialogRun"
  | "payRunMutation"
  | "setPayAccountId"
  | "setPayDialogRun"
>) {
  const { t } = useModuleTranslation(payrollCatalog);
  const review = useAdvanceReview(setPayDialogRun);
  const fx = usePayrollPaymentCurrency(payDialogRun?.date, !!payDialogRun);
  const { formatTransactionAmount } = useCurrencyContext();
  const { nativeRate, nativeInput, staleNativeRate, nativeTotal } = payDialogNativeState(payDialogRun, fx);
  return (
    <Dialog
      open={!!payDialogRun}
      onOpenChange={(open) => {
        if (!open) setPayDialogRun(null);
      }}
    >
      <DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto" data-testid="dialog-pay-run">
        <PaymentHeader payDialogRun={payDialogRun} nativeTotal={nativeTotal} />
        {payDialogRun && (
          <div className="space-y-4 py-2">
            <DraftSummary payDialogRun={payDialogRun} />
            <PayrollCurrencyControl
              fx={fx}
              amount={nativeTotal ?? payDialogRun.totalNet}
              input={nativeInput ? "native" : "usd"}
            />
            {staleNativeRate && <p className="text-sm text-destructive">{t("payroll.approvedRateChanged")}</p>}
            <div className="space-y-2">
              <Label>{t("payroll.paymentAccountCash")}</Label>
              <UnifiedAccountPicker
                options={cashAccounts.map((a) => ({ value: String(a.id), name: a.name }))}
                value={payAccountId}
                onChange={setPayAccountId}
                placeholder={t("payroll.selectCashAccount")}
                testId={"select-pay-account"}
              />
            </div>

            <Button
              type="button"
              variant="outline"
              disabled={review.isPending || payRunMutation.isPending}
              onClick={() => review.mutate(payDialogRun)}
              data-testid="button-refresh-advances"
            >
              {t("payroll.refreshAdvances")}
            </Button>
            {payDialogRun.advanceReview && (
              <p role="status" className="text-sm">
                {t("payroll.reviewAdvances")}
              </p>
            )}
            {/* Worker breakdown */}
            <PayRunWorkerBreakdown
              items={payDialogRun.items || []}
              nativeRate={nativeRate}
              formatAmount={formatAmount}
              formatTransactionAmount={formatTransactionAmount}
            />
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setPayDialogRun(null)} data-testid="button-cancel-pay">
            {uiLabel("cancel")}
          </Button>
          <Button
            onClick={() =>
              payDialogRun && payRunMutation.mutate({ runId: payDialogRun.id, accountId: payAccountId, ...fx.payload })
            }
            disabled={review.isPending || payRunMutation.isPending || !payAccountId || fx.blocked || staleNativeRate}
            data-testid="button-confirm-pay"
          >
            {payRunMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
                {t("payroll.processing")}
              </>
            ) : (
              <>
                <DollarSign className="h-4 w-4 me-2" />
                {t("payroll.confirmPayment")}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaymentHeader({
  payDialogRun,
  nativeTotal,
}: {
  payDialogRun: PayDialogRun | null;
  nativeTotal: string | null;
}) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  const { formatTransactionAmount } = useCurrencyContext();
  return (
    <DialogHeader>
      <DialogTitle>{t("payroll.payPayrollDraft")}</DialogTitle>
      <DialogDescription>
        {tNode("payroll.createLedgerEntries", {
          value: (
            <strong>
              {payDialogRun
                ? nativeTotal != null
                  ? formatTransactionAmount(nativeTotal, "ZMW")
                  : formatTransactionAmount(payDialogRun.totalNet, "USD")
                : ""}
            </strong>
          ),
        })}
      </DialogDescription>
    </DialogHeader>
  );
}
function DraftSummary({ payDialogRun }: { payDialogRun: PayDialogRun }) {
  return (
    <div className="rounded-md bg-muted/40 px-4 py-3 space-y-1">
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{uiLabel("date")}</span>
        <span className="font-medium">{payDialogRun.date}</span>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{uiLabel("workers")}</span>
        <span className="font-medium">{payDialogRun.itemCount}</span>
      </div>
      {payDialogRun.notes && (
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">{uiLabel("notes")}</span>
          <span className="font-medium">{payDialogRun.notes}</span>
        </div>
      )}
    </div>
  );
}
