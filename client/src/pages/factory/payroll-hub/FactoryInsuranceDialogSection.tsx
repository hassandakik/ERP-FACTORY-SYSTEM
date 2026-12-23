// Extracted from ./FactoryInsurance.tsx to keep that module under the source-size cap.
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { activationProps } from "@/lib/keyboardActivation";
import { BookOpen, DollarSign, Loader2, UserCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useFactoryInsuranceState } from "./useFactoryInsuranceState";
import { formatUsd } from "@/lib/moneyDisplay";

type ExtraCharges = ReturnType<typeof useFactoryInsuranceState>["extraCharges"];

const ACCOUNT_FIELDS = [
  { field: "debitAccountId", label: "Debit Account (Dr)" },
  { field: "creditAccountId", label: "Credit Account (Cr)" },
] as const;

export function FactoryInsuranceDialogSection({ extraCharges }: { extraCharges: ExtraCharges }) {
  const { form, setField, extraChargesMutation, ledgerAccounts, showExtraCharges, setShowExtraCharges } = extraCharges;
  const options = ledgerAccounts.map((account) => ({ value: String(account.id), name: account.name }));
  return (
    <Dialog
      open={showExtraCharges}
      onOpenChange={(v) => {
        if (!v) setShowExtraCharges(false);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add Extra Charges</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-1">
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Date</Label>
              <Input
                type="date"
                aria-label="Date"
                value={form.date}
                onChange={(e) => setField("date", e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Amount</Label>
              <NumericInput
                min="0"
                step="0.01"
                placeholder="0.00"
                aria-label="Amount"
                value={form.amount}
                onChange={(e) => setField("amount", e.target.value)}
              />
            </div>
          </div>
          {ACCOUNT_FIELDS.map(({ field, label }) => (
            <div key={field} className="space-y-1">
              <Label className="text-xs">{label}</Label>
              <UnifiedAccountPicker
                options={options}
                value={form[field]}
                onChange={(value) => setField(field, value)}
                placeholder="Search account name…"
                ariaLabel={label}
              />
            </div>
          ))}
          {/* Notes */}
          <div className="space-y-1">
            <Label>
              Notes <span className="text-xs text-muted-foreground">(saved as voucher description)</span>
            </Label>
            <Textarea
              placeholder="e.g. Extra insurance charge — July 2026"
              aria-label="Notes"
              value={form.notes}
              onChange={(e) => setField("notes", e.target.value)}
              rows={2}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setShowExtraCharges(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => extraChargesMutation.mutate()}
            disabled={
              extraChargesMutation.isPending ||
              !form.debitAccountId ||
              !form.creditAccountId ||
              !form.amount ||
              form.debitAccountId === form.creditAccountId
            }
            data-testid="button-extra-charges-submit"
          >
            {extraChargesMutation.isPending && <Loader2 className="h-4 w-4 animate-spin me-1" />}
            Post Voucher
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FactoryInsuranceSection({
  insExpenseBalance,
  insuranceExpenseAccount,
  stats,
}: Pick<ExtraCharges, "insExpenseBalance" | "insuranceExpenseAccount"> &
  Pick<ReturnType<typeof useFactoryInsuranceState>, "stats">) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Card className="relative overflow-hidden rounded-2xl border-blue-200 bg-blue-50 shadow-sm dark:border-blue-500/40 dark:bg-[hsl(var(--factory-hue)_67%_23%)]  ">
        <CardContent className="p-5">
          <div className="flex items-center gap-3">
            <Users className="h-10 w-10 shrink-0 rounded-xl bg-blue-500/15 p-2 text-blue-600 dark:bg-blue-400/20 dark:text-sky-300" />
            <span className="text-sm font-medium text-muted-foreground">Total Members</span>
          </div>
          <div
            className="mt-2 text-3xl font-bold tracking-tight text-blue-900 dark:text-sky-100"
            data-testid="stat-total"
          >
            {stats.total}
          </div>
        </CardContent>
      </Card>
      <Card className="relative overflow-hidden rounded-2xl border-success-soft-border bg-emerald-50 shadow-sm dark:bg-card  ">
        <CardContent className="p-5">
          <div className="flex items-center gap-3">
            <UserCheck className="h-10 w-10 shrink-0 rounded-xl bg-success-soft p-2 text-success-soft-foreground" />
            <span className="text-sm font-medium text-muted-foreground">Active</span>
          </div>
          <div
            className="mt-2 text-3xl font-bold tracking-tight text-success-soft-foreground"
            data-testid="stat-active"
          >
            {stats.active}
          </div>
        </CardContent>
      </Card>
      <Card className="relative overflow-hidden rounded-2xl border-violet-200 bg-blue-50 shadow-sm dark:border-violet-500/40 dark:bg-[hsl(var(--factory-hue)_42%_26%)]  ">
        <CardContent className="p-5">
          <div className="flex items-center gap-3">
            <DollarSign className="h-10 w-10 shrink-0 rounded-xl bg-violet-500/15 p-2 text-violet-600 dark:bg-violet-400/20 dark:text-violet-300" />
            <span className="text-sm font-medium text-muted-foreground">Monthly Total</span>
          </div>
          <div
            className="mt-2 text-3xl font-bold tracking-tight text-violet-900 dark:text-violet-100"
            data-testid="stat-amount"
          >
            {formatUsd(stats.totalAmount, stats.totalAmount % 1 === 0 ? 0 : 2)}
          </div>
        </CardContent>
      </Card>
      <Card
        className={`relative overflow-hidden rounded-2xl border-warning-soft-border bg-amber-50 shadow-sm dark:bg-card ${insuranceExpenseAccount ? "cursor-pointer transition-all hover:ring-2 hover:ring-amber-500/30" : ""}`}
        {...(insuranceExpenseAccount
          ? activationProps(() =>
              window.open(`/factory/accounts?accountId=${insuranceExpenseAccount.id}&accountType=ledger`, "_blank")
            )
          : {})}
      >
        <CardContent className="p-5">
          <div className="flex items-center gap-3">
            <BookOpen className="h-10 w-10 shrink-0 rounded-xl bg-warning-soft p-2 text-warning-soft-foreground" />
            <span className="text-sm font-medium text-muted-foreground">Insurance Expense</span>
          </div>
          <div
            className="mt-2 font-mono text-3xl font-bold tracking-tight text-warning-soft-foreground"
            data-testid="stat-expense-balance"
          >
            {insExpenseBalance != null
              ? (() => {
                  const v = Math.abs(insExpenseBalance.balance);
                  return `${v % 1 === 0 ? v.toFixed(0) : v.toFixed(2)}`;
                })()
              : "—"}
          </div>
          {insExpenseBalance != null && (
            <div className="text-xs text-muted-foreground mt-0.5">
              {insExpenseBalance.balance <= 0 ? "Cr balance" : "Dr balance"}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
