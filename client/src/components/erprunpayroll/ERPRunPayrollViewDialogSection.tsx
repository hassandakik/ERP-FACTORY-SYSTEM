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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useERPRunPayrollViewState } from "./ERPRunPayrollViewSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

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
  return (
    <div className="border rounded-md overflow-hidden max-h-56 overflow-y-auto">
      <Table mobileLayout="cards">
        <TableHeader>
          <TableRow>
            <TableHead className="text-xs">{uiLabel("worker")}</TableHead>
            <TableHead className="text-end text-xs">{t("payroll.base")}</TableHead>
            <TableHead className="text-end text-xs">{uiLabel("advanceDeduction")}</TableHead>
            <TableHead className="text-end text-xs">{t("payroll.payrollDeduction")}</TableHead>
            <TableHead className="text-end text-xs">{uiLabel("netPay")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((it, idx) => (
            <TableRow key={idx}>
              <TableCell className="text-sm py-2">{it.employeeName}</TableCell>
              <TableCell className="text-end text-sm py-2">
                {nativeRate != null
                  ? formatTransactionAmount(
                      it.nativeSalaryZmw ?? new Decimal(it.baseSalary).times(nativeRate).toFixed(2),
                      "ZMW"
                    )
                  : formatTransactionAmount(it.baseSalary, "USD")}
              </TableCell>
              <TableCell className="text-end text-sm py-2 text-warning-soft-foreground">
                {parseFloat(it.deduction) > 0 ? `-${formatAmount(parseFloat(it.deduction))}` : "—"}
              </TableCell>
              <TableCell className="text-end text-sm py-2 text-warning-soft-foreground">
                {parseFloat(it.payrollDeduction || "0") > 0
                  ? `-${formatAmount(parseFloat(it.payrollDeduction || "0"))}`
                  : "—"}
              </TableCell>
              <TableCell className="text-end text-sm py-2 font-semibold">
                {nativeRate != null
                  ? formatTransactionAmount(
                      it.nativeNetPayZmw ?? new Decimal(it.netPay).times(nativeRate).toFixed(2),
                      "ZMW"
                    )
                  : formatTransactionAmount(it.netPay, "USD")}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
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
  const { t, tNode } = useModuleTranslation(payrollCatalog);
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
      <DialogContent className="max-w-lg" data-testid="dialog-pay-run">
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

        {payDialogRun && (
          <div className="space-y-4 py-2">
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
            disabled={payRunMutation.isPending || !payAccountId || fx.blocked || staleNativeRate}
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
