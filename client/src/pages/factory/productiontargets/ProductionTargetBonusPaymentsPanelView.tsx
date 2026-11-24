// Extracted from ./ProductionTargetBonusPaymentsPanel.tsx to keep that module under the source-size cap.
import { Banknote, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Input } from "@/components/ui/input";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { ProductionTargetWeeklyBonusPaymentsPanel } from "./ProductionTargetWeeklyBonusPaymentsPanel";
import { fmtAmount } from "./ProductionTargetBonusPaymentsPanelTypes";
import { ProductionTargetBonusPaymentsTable } from "./ProductionTargetBonusPaymentsTable";
import { ProductionTargetBonusReverseDialog } from "./ProductionTargetBonusReverseDialog";
import { useProductionTargetBonusPaymentsState } from "./useProductionTargetBonusPaymentsState";
import { useProductionTargetBonusPaymentsPosting } from "./useProductionTargetBonusPaymentsPosting";

/** Separate financial confirmation from the Phase 4 approve/reject workflow. */
export function ProductionTargetBonusPaymentsPanel({ initialDate }: { initialDate: string }) {
  const productionTargetBonusPaymentsState = useProductionTargetBonusPaymentsState(initialDate);
  const {
    toast,
    start,
    setStart,
    end,
    setEnd,
    selected,
    setSelected,
    accountId,
    setAccountId,
    paymentDate,
    setPaymentDate,
    reviewOpen,
    setReviewOpen,
    reverseRow,
    setReverseRow,
    reversalDate,
    setReversalDate,
    reversalReason,
    setReversalReason,
    datesValid,
    canViewPayments,
    data,
    error,
    isLoading,
    accountResponse,
    accountsError,
  } = productionTargetBonusPaymentsState;

  const productionTargetBonusPaymentsPosting = useProductionTargetBonusPaymentsPosting({
    data,
    selected,
    accountResponse,
    accountId,
    paymentDate,
    isLoading,
    toast,
    setSelected,
    setReviewOpen,
    reverseRow,
    reversalDate,
    reversalReason,
    setReverseRow,
    setReversalReason,
  });
  const { rows, payable, chosen, total, allChosen, cashAccounts, canPost, postMutation, reverseMutation } =
    productionTargetBonusPaymentsPosting;

  if (!canViewPayments) return null;

  return (
    <>
      <Card className="overflow-hidden shadow-none" data-testid="production-target-bonus-payments">
        <CardHeader className="border-b bg-muted/20">
          <div className="flex items-center gap-2">
            <Banknote className="h-5 w-5 text-primary" />
            <CardTitle className="text-lg">Approved Bonus Payments</CardTitle>
          </div>
          <p className="text-sm text-muted-foreground">
            Pay approved extra-bale bonuses separately from salary. Choose the paying account and payment date, review
            the total, then explicitly post to Payroll Deposit Expense. USD only until verified FX is available.
          </p>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-xs text-muted-foreground">
              Production from
              <Input
                type="date"
                aria-label="Payment production from"
                value={start}
                onChange={(e) => {
                  setStart(e.target.value);
                  setSelected([]);
                }}
                className="w-[165px]"
              />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              To
              <Input
                type="date"
                aria-label="Payment production to"
                value={end}
                onChange={(e) => {
                  setEnd(e.target.value);
                  setSelected([]);
                }}
                className="w-[165px]"
              />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Payment date
              <Input
                type="date"
                aria-label="Bonus payment date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-[165px]"
              />
            </label>
            <label className="min-w-[220px] flex-1 space-y-1 text-xs text-muted-foreground">
              Pay from Cash / Bank (USD)
              <UnifiedAccountPicker
                options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
                value={accountId}
                onChange={setAccountId}
                placeholder="Select paying account"
                ariaLabel="Pay bonus from account"
              />
            </label>
          </div>
          {!datesValid && (
            <p className="text-sm text-destructive" role="alert">
              Choose a valid date range of up to one year.
            </p>
          )}
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {(error as Error).message}
            </p>
          )}
          {accountsError && <p className="text-sm text-muted-foreground">{(accountsError as Error).message}</p>}
          <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
            <Button
              variant="outline"
              size="sm"
              disabled={!payable.length}
              onClick={() => setSelected(allChosen ? [] : payable.map((row) => row.reviewId))}
            >
              {allChosen ? "Clear selection" : "Select all unpaid"}
            </Button>
            <div className="mr-auto text-sm text-muted-foreground">
              <strong className="text-foreground">{chosen.length}</strong> approved bonuses selected
              <span className="ml-2 font-semibold tabular-nums text-foreground">{fmtAmount(total)}</span>
            </div>
            <Button
              disabled={!canPost || postMutation.isPending}
              onClick={() => setReviewOpen(true)}
              data-testid="button-review-production-bonus-payment"
            >
              <CheckCircle2 className="mr-2 h-4 w-4" /> Review and Post
            </Button>
          </div>
          <ProductionTargetBonusPaymentsTable
            isLoading={isLoading}
            rows={rows}
            selected={selected}
            setSelected={setSelected}
            setReviewOpen={setReviewOpen}
            setReverseRow={setReverseRow}
            setReversalDate={setReversalDate}
            setReversalReason={setReversalReason}
          />
          <p className="text-xs text-muted-foreground">
            A paid or reversed worker/date can never be posted again automatically. Reversals create their own audit
            voucher. Approval and payment are separate steps.
          </p>
        </CardContent>

        <AlertDialog open={reviewOpen} onOpenChange={setReviewOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Confirm Production Targets bonus payment</AlertDialogTitle>
              <AlertDialogDescription>
                Pay {chosen.length} approved bonuses totaling <strong>{fmtAmount(total)}</strong> from
                <strong>
                  {" "}
                  {cashAccounts.find((account) => String(account.id) === accountId)?.name || "selected account"}
                </strong>{" "}
                on {paymentDate}. This creates a Payment voucher (Debit Payroll Deposit Expense / Credit selected
                account). It also records each payment in Factory Daybook. Review before posting.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="max-h-52 space-y-2 overflow-y-auto rounded-md border p-3 text-sm">
              <p className="font-semibold">Verified calculation · approved daily review</p>
              {chosen.map((row) => (
                <div
                  key={row.reviewId}
                  className="border-t pt-2"
                  data-testid={`daily-payment-calculation-${row.reviewId}`}
                >
                  <div className="font-medium">
                    {row.workerName} · {row.date}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Target {row.targetBales} · credited {row.creditedBales} · extra {row.extraBales} ×{" "}
                    {fmtAmount(row.ratePerBale)} per bale
                  </div>
                  <div className="font-semibold">Approved to pay: {fmtAmount(row.approvedAmount)}</div>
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
                ariaLabel={"Confirm daily bonus paying account"}
              />
            </label>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={postMutation.isPending}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={!canPost || postMutation.isPending}
                onClick={(event) => {
                  event.preventDefault();
                  postMutation.mutate();
                }}
              >
                {postMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Approve Payment & Pay
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <ProductionTargetBonusReverseDialog
          reverseRow={reverseRow}
          setReverseRow={setReverseRow}
          reversalDate={reversalDate}
          setReversalDate={setReversalDate}
          reversalReason={reversalReason}
          setReversalReason={setReversalReason}
          reverseMutation={reverseMutation}
        />
      </Card>
      <ProductionTargetWeeklyBonusPaymentsPanel initialDate={initialDate} />
    </>
  );
}
