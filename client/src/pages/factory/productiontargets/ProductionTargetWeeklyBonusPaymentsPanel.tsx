import { Banknote } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { exportWeeklyBonusPaymentsExcel } from "./weeklyBonusPaymentsExcel";
import {
  usd,
  useProductionTargetWeeklyBonusPaymentsPanelState,
} from "./useProductionTargetWeeklyBonusPaymentsPanelState";
import { ProductionTargetWeeklyBonusPaymentsPanelSection1 } from "./ProductionTargetWeeklyBonusPaymentsPanelSection1";

/** Phase 15 financial surface: one immutable approved worker/week per cash payment. */
export function ProductionTargetWeeklyBonusPaymentsPanel(props: { initialDate: string }) {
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
    reason,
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
    setReason,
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
      toast({ title: "Weekly bonus Excel exported" });
    } catch (error) {
      toast({ title: "Excel export failed", description: (error as Error).message, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  }
  return (
    <Card className="overflow-hidden shadow-none" data-testid="production-weekly-bonus-payments">
      <CardHeader className="border-b bg-muted/20">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Banknote className="h-5 w-5 text-primary" /> Weekly Flat Bonus Payments
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Pay approved weekly flat bonuses from an active USD Cash or Bank account. Every payment debits Payroll Deposit
          Expense, credits the selected account, and creates a Payment voucher plus Factory Daybook entry. Reversed
          bonuses stay locked.
        </p>
      </CardHeader>
      <ProductionTargetWeeklyBonusPaymentsPanelSection1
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
        setReason={setReason}
        setReversalDate={setReversalDate}
        setReverseRow={setReverseRow}
        audit={audit}
      />
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm weekly flat bonus payment</AlertDialogTitle>
            <AlertDialogDescription>
              Pay {chosen.length} approved worker/week bonuses totaling {usd(total)} from{" "}
              {cashAccounts.find((a) => String(a.id) === accountId)?.name ?? "selected account"} on {paymentDate}. Each
              payment creates a balanced voucher: Debit Payroll Deposit Expense / Credit selected Cash or Bank. These
              payments are permanent claims; a reversal will not allow another automatic payout.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border p-3 text-sm">
            <p className="font-semibold">Approved weekly calculation</p>
            {chosen.map((r) => (
              <div key={String(r.reviewId)} className="border-t pt-2">
                <p className="font-medium">
                  {r.workerName} · {r.weekStart} – {r.weekEnd}
                </p>
                <p className="text-xs text-muted-foreground">
                  Weekly target {r.targetBales} · credited {r.creditedBales} · extra {r.extraBales}
                </p>
                <p className="text-xs text-muted-foreground">
                  {(r.snapshot?.categories ?? []).map((c) => c.categoryLabel + " " + c.creditedBales).join(" · ")}
                </p>
                <p className="font-semibold">Approved fixed weekly bonus: {usd(r.approvedAmount)}</p>
              </div>
            ))}
          </div>
          <label className="space-y-1 text-sm">
            Pay from Cash / Bank (USD)
            <UnifiedAccountPicker
              options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
              value={accountId}
              onChange={setAccountId}
              placeholder={"Choose paying account"}
              ariaLabel={"Confirm weekly bonus paying account"}
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={payment.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!canPay || payment.isPending}
              onClick={(e) => {
                e.preventDefault();
                payment.mutate();
              }}
            >
              {payment.isPending ? "Posting…" : "Approve Payment & Pay"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog
        open={reverseRow !== null}
        onOpenChange={(open) => {
          if (!open) setReverseRow(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reverse weekly bonus payment</DialogTitle>
            <DialogDescription>
              Creates a reversing Receipt voucher; the original claim remains locked.
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm">
            {reverseRow?.workerName} · {reverseRow?.weekStart} · {usd(reverseRow?.approvedAmount ?? "0")}
          </p>
          <label className="space-y-1 text-sm">
            Reversal date
            <Input type="date" value={reversalDate} onChange={(e) => setReversalDate(e.target.value)} />
          </label>
          <label className="space-y-1 text-sm">
            Reason (required)
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain the correction"
              maxLength={400}
            />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={reversal.isPending} onClick={() => setReverseRow(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={reversal.isPending || !reason.trim() || !reversalDate}
              onClick={() => reversal.mutate()}
            >
              {reversal.isPending ? "Reversing…" : "Confirm Reversal"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
