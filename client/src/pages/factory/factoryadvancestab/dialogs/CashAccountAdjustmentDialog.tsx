import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
/**
 * CashAccountAdjustmentDialog — extracted from AdvancesView.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useAdvancesModel } from "../advances/useAdvancesModel";

type AdvancesModel = ReturnType<typeof useAdvancesModel>;
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ViewUsd } from "@/components/ViewUsd";

export function CashAccountAdjustmentDialog({
  cashAccounts,
  cashAdjForm,
  cashAdjMutation,
  cashAdjOpen,
  setCashAdjForm,
  setCashAdjOpen,
}: {
  cashAccounts: AdvancesModel["cashAccounts"];
  cashAdjForm: AdvancesModel["cashAdjForm"];
  cashAdjMutation: AdvancesModel["cashAdjMutation"];
  cashAdjOpen: AdvancesModel["cashAdjOpen"];
  setCashAdjForm: AdvancesModel["setCashAdjForm"];
  setCashAdjOpen: AdvancesModel["setCashAdjOpen"];
}) {
  return (
    <Dialog
      open={cashAdjOpen}
      onOpenChange={(open) => {
        setCashAdjOpen(open);
      }}
    >
      <DialogContent className="max-w-lg">
        <CashAdjustmentHeader />

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>
              Cash Account <span className="text-destructive">*</span>
            </Label>
            <UnifiedAccountPicker
              options={(cashAccounts || []).map((account) => ({ value: String(account.id), name: account.name }))}
              value={cashAdjForm.cashAccountId}
              onChange={(v) => setCashAdjForm((p) => ({ ...p, cashAccountId: v }))}
              placeholder={"Select cash account"}
              testId={"select-cadj-account"}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="cash-adjustment-amount">
                Adjustment Amount <span className="text-destructive">*</span>
              </Label>
              <NumericInput
                id="cash-adjustment-amount"
                min="0.01"
                step="0.01"
                placeholder="0.00"
                value={cashAdjForm.amount}
                onChange={(e) => setCashAdjForm((p) => ({ ...p, amount: e.target.value }))}
                data-testid="input-cadj-amount"
              />
            </div>
            <div className="space-y-2">
              <Label>Direction</Label>
              <Select
                value={cashAdjForm.direction}
                onValueChange={(v) => setCashAdjForm((p) => ({ ...p, direction: v }))}
              >
                <SelectTrigger aria-label="Direction" data-testid="select-cadj-direction">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="credit">Credit — reduce balance ↓</SelectItem>
                  <SelectItem value="debit">Debit — increase balance ↑</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="cash-adjustment-date">
              Date <span className="text-destructive">*</span>
            </Label>
            <Input
              id="cash-adjustment-date"
              type="date"
              value={cashAdjForm.date}
              onChange={(e) => setCashAdjForm((p) => ({ ...p, date: e.target.value }))}
              data-testid="input-cadj-date"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="cash-adjustment-narration">Narration</Label>
            <Input
              id="cash-adjustment-narration"
              value={cashAdjForm.narration}
              onChange={(e) => setCashAdjForm((p) => ({ ...p, narration: e.target.value }))}
              data-testid="input-cadj-narration"
            />
          </div>

          {/* Journal preview */}
          {cashAdjForm.cashAccountId && cashAdjForm.amount && parseFloat(cashAdjForm.amount) > 0 && (
            <CashAdjustmentJournalPreview cashAccounts={cashAccounts} cashAdjForm={cashAdjForm} />
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setCashAdjOpen(false)} data-testid="button-cadj-cancel">
            Cancel
          </Button>
          <Button
            onClick={() => cashAdjMutation.mutate(cashAdjForm)}
            disabled={
              !cashAdjForm.cashAccountId ||
              !cashAdjForm.amount ||
              !cashAdjForm.date ||
              parseFloat(cashAdjForm.amount) <= 0 ||
              cashAdjMutation.isPending
            }
            data-testid="button-cadj-confirm"
          >
            {cashAdjMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
                Posting…
              </>
            ) : (
              <ViewUsd
                prefix={`Post ${cashAdjForm.direction === "credit" ? "Credit" : "Debit"} — `}
                value={cashAdjForm.amount}
              />
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CashAdjustmentHeader() {
  return (
    <DialogHeader>
      <DialogTitle>Cash Account Balance Adjustment</DialogTitle>
      <DialogDescription>
        Posts a correcting journal entry against the cash account without modifying any existing records.
      </DialogDescription>
    </DialogHeader>
  );
}

function CashAdjustmentJournalPreview({
  cashAccounts,
  cashAdjForm,
}: Pick<AdvancesModel, "cashAccounts" | "cashAdjForm">) {
  const acct = (cashAccounts || []).find((a) => String(a.id) === cashAdjForm.cashAccountId);
  const isCredit = cashAdjForm.direction === "credit";
  return (
    <div className="rounded-md border overflow-hidden text-sm">
      <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere px-3 py-1.5 bg-muted/20 text-xs font-medium text-muted-foreground">
        <span>Account</span>
        <span className="text-end text-blue-600 dark:text-blue-400">DR</span>
        <span className="text-end text-warning-soft-foreground">CR</span>
      </div>
      <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere px-3 py-2 border-t">
        <span className="text-muted-foreground">Advance Adjustments</span>
        <span className="text-end font-mono text-blue-700 dark:text-blue-400">
          {isCredit ? <ViewUsd value={cashAdjForm.amount} /> : "—"}
        </span>
        <span className="text-end font-mono text-warning-soft-foreground">
          {isCredit ? "—" : <ViewUsd value={cashAdjForm.amount} />}
        </span>
      </div>
      <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere px-3 py-2 border-t">
        <span className="text-muted-foreground">{acct?.name ?? "Cash Account"}</span>
        <span className="text-end font-mono text-blue-700 dark:text-blue-400">
          {isCredit ? "—" : <ViewUsd value={cashAdjForm.amount} />}
        </span>
        <span className="text-end font-mono text-warning-soft-foreground">
          {isCredit ? <ViewUsd value={cashAdjForm.amount} /> : "—"}
        </span>
      </div>
    </div>
  );
}
