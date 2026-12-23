// Extracted from ./FactoryInsurance.tsx to keep that module under the source-size cap.
import { searchAny } from "@shared/searchNormalization";
import { BookOpen, DollarSign, Loader2, Search, UserCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useFactoryInsuranceState } from "./useFactoryInsuranceState";
import { formatUsd } from "@/lib/moneyDisplay";

export function FactoryInsuranceDialogSection({
  ecAmount,
  ecCrId,
  ecCrOpen,
  ecCrRef,
  ecCrSearch,
  ecDate,
  ecDrId,
  ecDrOpen,
  ecDrRef,
  ecDrSearch,
  ecNotes,
  extraChargesMutation,
  ledgerAccounts,
  setEcAmount,
  setEcCrId,
  setEcCrOpen,
  setEcCrSearch,
  setEcDate,
  setEcDrId,
  setEcDrOpen,
  setEcDrSearch,
  setEcNotes,
  setShowExtraCharges,
  showExtraCharges,
}: Pick<
  ReturnType<typeof useFactoryInsuranceState>,
  | "ecAmount"
  | "ecCrId"
  | "ecCrOpen"
  | "ecCrRef"
  | "ecCrSearch"
  | "ecDate"
  | "ecDrId"
  | "ecDrOpen"
  | "ecDrRef"
  | "ecDrSearch"
  | "ecNotes"
  | "extraChargesMutation"
  | "ledgerAccounts"
  | "setEcAmount"
  | "setEcCrId"
  | "setEcCrOpen"
  | "setEcCrSearch"
  | "setEcDate"
  | "setEcDrId"
  | "setEcDrOpen"
  | "setEcDrSearch"
  | "setEcNotes"
  | "setShowExtraCharges"
  | "showExtraCharges"
>) {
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
              <Label htmlFor="extra-charge-date">Date</Label>
              <Input id="extra-charge-date" type="date" value={ecDate} onChange={(e) => setEcDate(e.target.value)} />
            </div>
            <ExtraChargeAmountField ecAmount={ecAmount} setEcAmount={setEcAmount} />
          </div>
          {/* DR Account */}
          <div className="space-y-1" ref={ecDrRef}>
            <Label htmlFor="extra-charge-debit">Debit Account (Dr)</Label>
            <div className="relative">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                id="extra-charge-debit"
                className="ps-8"
                placeholder="Search account name…"
                value={ecDrSearch}
                onFocus={() => setEcDrOpen(true)}
                onChange={(e) => {
                  setEcDrSearch(e.target.value);
                  setEcDrId(null);
                  setEcDrOpen(true);
                }}
              />
              {ecDrOpen && (
                <div className="absolute z-50 mt-1 w-full max-h-48 overflow-y-auto rounded-md border bg-popover shadow-md text-sm">
                  {ledgerAccounts
                    .filter((a) => searchAny(ecDrSearch, a.name, a.code))
                    .slice(0, 60)
                    .map((a) => (
                      <div
                        key={a.id}
                        className="px-3 py-2 cursor-pointer hover:bg-muted"
                        onMouseDown={() => {
                          setEcDrId(a.id);
                          setEcDrSearch(a.name);
                          setEcDrOpen(false);
                        }}
                      >
                        {a.name}
                      </div>
                    ))}
                  {ledgerAccounts.filter((a) => searchAny(ecDrSearch, a.name, a.code)).length === 0 && (
                    <div className="px-3 py-2 text-muted-foreground italic">No accounts found</div>
                  )}
                </div>
              )}
            </div>
          </div>
          {/* CR Account */}
          <div className="space-y-1" ref={ecCrRef}>
            <Label htmlFor="extra-charge-credit">Credit Account (Cr)</Label>
            <div className="relative">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                id="extra-charge-credit"
                className="ps-8"
                placeholder="Search account name…"
                value={ecCrSearch}
                onFocus={() => setEcCrOpen(true)}
                onChange={(e) => {
                  setEcCrSearch(e.target.value);
                  setEcCrId(null);
                  setEcCrOpen(true);
                }}
              />
              {ecCrOpen && (
                <div className="absolute z-50 mt-1 w-full max-h-48 overflow-y-auto rounded-md border bg-popover shadow-md text-sm">
                  {ledgerAccounts
                    .filter((a) => searchAny(ecCrSearch, a.name, a.code))
                    .slice(0, 60)
                    .map((a) => (
                      <div
                        key={a.id}
                        className="px-3 py-2 cursor-pointer hover:bg-muted"
                        onMouseDown={() => {
                          setEcCrId(a.id);
                          setEcCrSearch(a.name);
                          setEcCrOpen(false);
                        }}
                      >
                        {a.name}
                      </div>
                    ))}
                  {ledgerAccounts.filter((a) => searchAny(ecCrSearch, a.name, a.code)).length === 0 && (
                    <div className="px-3 py-2 text-muted-foreground italic">No accounts found</div>
                  )}
                </div>
              )}
            </div>
          </div>
          {/* Notes */}
          <div className="space-y-1">
            <Label htmlFor="extra-charge-notes">
              Notes <span className="text-xs text-muted-foreground">(saved as voucher description)</span>
            </Label>
            <Textarea
              id="extra-charge-notes"
              placeholder="e.g. Extra insurance charge — July 2026"
              value={ecNotes}
              onChange={(e) => setEcNotes(e.target.value)}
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
            disabled={extraChargesMutation.isPending || !ecDrId || !ecCrId || !ecAmount || ecDrId === ecCrId}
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

function ExtraChargeAmountField({
  ecAmount,
  setEcAmount,
}: Pick<Parameters<typeof FactoryInsuranceDialogSection>[0], "ecAmount" | "setEcAmount">) {
  return (
    <div className="space-y-1">
      <Label htmlFor="extra-charge-amount">Amount</Label>
      <NumericInput
        id="extra-charge-amount"
        min="0"
        step="0.01"
        placeholder="0.00"
        value={ecAmount}
        onChange={(e) => setEcAmount(e.target.value)}
      />
    </div>
  );
}

export function FactoryInsuranceSection({
  insExpenseBalance,
  insuranceExpenseAccount,
  stats,
}: Pick<ReturnType<typeof useFactoryInsuranceState>, "insExpenseBalance" | "insuranceExpenseAccount" | "stats">) {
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
        onClick={() =>
          insuranceExpenseAccount &&
          window.open(`/factory/accounts?accountId=${insuranceExpenseAccount.id}&accountType=ledger`, "_blank")
        }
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
