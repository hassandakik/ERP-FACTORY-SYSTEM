import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
/**
 * BulkAdvanceDialog — extracted from AdvancesView.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import { useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import {
  BulkAdvanceWorkerAmountsTable,
  type AdvancesModel,
  type AmountDueRecord,
} from "./BulkAdvanceWorkerAmountsTable";
import { formatNumber } from "@/lib/format/numbers";

export function BulkAdvanceDialog({
  bulkAmounts,
  bulkForm,
  bulkMutation,
  bulkOpen,
  bulkSelected,
  cashAccounts,
  setBulkAmounts,
  setBulkForm,
  setBulkOpen,
  setBulkSelected,
  workers,
}: {
  bulkAmounts: AdvancesModel["bulkAmounts"];
  bulkForm: AdvancesModel["bulkForm"];
  bulkMutation: AdvancesModel["bulkMutation"];
  bulkOpen: AdvancesModel["bulkOpen"];
  bulkSelected: AdvancesModel["bulkSelected"];
  cashAccounts: AdvancesModel["cashAccounts"];
  setBulkAmounts: AdvancesModel["setBulkAmounts"];
  setBulkForm: AdvancesModel["setBulkForm"];
  setBulkOpen: AdvancesModel["setBulkOpen"];
  setBulkSelected: AdvancesModel["setBulkSelected"];
  workers: AdvancesModel["workers"];
}) {
  const { data: amountDue = {} } = useQuery<AmountDueRecord>({
    queryKey: ["/api/factory/workers/amount-due"],
    queryFn: async () => {
      const res = await fetch("/api/factory/workers/amount-due", { credentials: "include" });
      if (!res.ok) return {};
      return res.json();
    },
    enabled: bulkOpen,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const fmtDue = (n: number) => formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtDate = (s: string) =>
    new Date(s + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });

  return (
    <Dialog
      open={bulkOpen}
      onOpenChange={(open) => {
        if (!open) {
          setBulkOpen(false);
          setBulkAmounts({});
          setBulkSelected(new Set());
        }
      }}
    >
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Bulk Advance</DialogTitle>
          <DialogDescription>Record advances for multiple workers at once</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {/* Shared fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Date</Label>
              <Input
                type="date"
                value={bulkForm.advanceDate}
                onChange={(e) => setBulkForm((p) => ({ ...p, advanceDate: e.target.value }))}
                data-testid="input-bulk-advance-date"
              />
            </div>
            <div className="space-y-2">
              <Label>Cash Account</Label>
              <UnifiedAccountPicker
                options={(cashAccounts || []).map((account) => ({ value: String(account.id), name: account.name }))}
                value={bulkForm.cashAccountId}
                onChange={(v) => setBulkForm((p) => ({ ...p, cashAccountId: v }))}
                placeholder={"Optional"}
                testId={"select-bulk-cash-account"}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Repayment Type</Label>
              <Select
                value={bulkForm.repaymentType}
                onValueChange={(v) => setBulkForm((p) => ({ ...p, repaymentType: v }))}
              >
                <SelectTrigger data-testid="select-bulk-repayment-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="salary_deduction">Deduct from Salary</SelectItem>
                  <SelectItem value="manual_repayment">Manual Repayment (Loan)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Notes</Label>
              <Input
                placeholder="Optional notes for all"
                value={bulkForm.notes}
                onChange={(e) => setBulkForm((p) => ({ ...p, notes: e.target.value }))}
                data-testid="input-bulk-notes"
              />
            </div>
          </div>

          {/* Worker table */}
          <BulkAdvanceWorkerAmountsTable
            setBulkSelected={setBulkSelected}
            workers={workers}
            bulkSelected={bulkSelected}
            amountDue={amountDue}
            fmtDue={fmtDue}
            fmtDate={fmtDate}
            bulkAmounts={bulkAmounts}
            setBulkAmounts={setBulkAmounts}
          />
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setBulkOpen(false)} data-testid="button-cancel-bulk-advance">
            Cancel
          </Button>
          <Button
            onClick={() => bulkMutation.mutate()}
            disabled={
              bulkMutation.isPending ||
              Array.from(bulkSelected).filter((wid) => parseFloat(bulkAmounts[wid] || "0") > 0).length === 0
            }
            data-testid="button-submit-bulk-advance"
          >
            {bulkMutation.isPending
              ? "Saving..."
              : `Record ${Array.from(bulkSelected).filter((wid) => parseFloat(bulkAmounts[wid] || "0") > 0).length || ""} Advance(s)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
