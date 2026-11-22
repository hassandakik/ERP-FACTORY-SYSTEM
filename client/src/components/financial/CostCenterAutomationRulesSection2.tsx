// Extracted from ./CostCenterAutomationRules.tsx
import Decimal from "decimal.js";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Plus, Trash2 } from "lucide-react";
import { type CostCenter } from "@/api/costCentersApi";
import type { UseMutationResult } from "@tanstack/react-query";

export type Account = { id: number; code: string; name: string; accountType: string };

export type DraftSplit = { costCenterId: string; percent: string };

export type FormState = {
  sourceKind: "VOUCHER_ENTRY" | "FACTORY_DAYBOOK";
  ledgerAccountId: string;
  sourceModule: string;
  factoryTxType: string;
  reason: string;
  splits: DraftSplit[];
};

export const initialForm = (): FormState => ({
  sourceKind: "VOUCHER_ENTRY",
  ledgerAccountId: "",
  sourceModule: "all",
  factoryTxType: "EXPENSE",
  reason: "Update automatic cost center mapping",
  splits: [{ costCenterId: "", percent: "100" }],
});

const factoryTypes = ["EXPENSE", "OPERATING_EXPENSE", "FACTORY_EXPENSE"] as const;

export function CostCenterAutomationRulesSection2({
  open,
  setOpen,
  editing,
  isFactory,
  form,
  setForm,
  accountsLoading,
  accountData,
  editSplit,
  centers,
  percentTotal,
  valid,
  save,
}: {
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  editing: boolean;
  isFactory: boolean;
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  accountsLoading: boolean;
  accountData: { accounts: Account[] } | undefined;
  editSplit: (index: number, patch: Partial<DraftSplit>) => void;
  centers: CostCenter[];
  percentTotal: Decimal;
  valid: boolean;
  save: UseMutationResult<unknown, Error, void, unknown>;
}) {
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-2xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit" : "New"} Automatic Allocation Rule</DialogTitle>
          <DialogDescription>
            Configured rule applies only to eligible future postings. 100% assigns the full amount; lower totals leave a
            portion Unallocated.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {isFactory && (
            <div className="space-y-1">
              <Label>Source</Label>
              <Select
                value={form.sourceKind}
                disabled={editing}
                onValueChange={(v) => setForm({ ...initialForm(), sourceKind: v as FormState["sourceKind"] })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="VOUCHER_ENTRY">Posted expense ledger account</SelectItem>
                  <SelectItem value="FACTORY_DAYBOOK">Standalone Factory expense</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          {form.sourceKind === "VOUCHER_ENTRY" ? (
            <>
              <div className="space-y-1">
                <Label>Expense Ledger Account</Label>
                <Select
                  value={form.ledgerAccountId}
                  disabled={editing || accountsLoading}
                  onValueChange={(v) => setForm((p) => ({ ...p, ledgerAccountId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose an expense account" />
                  </SelectTrigger>
                  <SelectContent>
                    {(accountData?.accounts || []).map((a) => (
                      <SelectItem key={a.id} value={String(a.id)}>
                        {a.code} — {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Source Module</Label>
                <Select
                  value={form.sourceModule}
                  disabled={editing}
                  onValueChange={(v) => setForm((p) => ({ ...p, sourceModule: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any source (fallback)</SelectItem>
                    <SelectItem value="ERP">ERP only</SelectItem>
                    <SelectItem value="FACTORY">Factory only</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          ) : (
            <div className="space-y-1">
              <Label>Standalone Daybook Expense Type</Label>
              <Select
                value={form.factoryTxType}
                disabled={editing}
                onValueChange={(v) => setForm((p) => ({ ...p, factoryTxType: v }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {factoryTypes.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-2">
            <Label>Assign to Cost Centers</Label>
            {form.splits.map((split, index) => (
              <div key={index} className="flex flex-col sm:flex-row gap-2 items-end rounded-md border p-2">
                <div className="w-full flex-1">
                  <Label className="text-xs">Cost Center</Label>
                  <Select value={split.costCenterId} onValueChange={(v) => editSplit(index, { costCenterId: v })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select center" />
                    </SelectTrigger>
                    <SelectContent>
                      {centers
                        .filter((c) => c.active)
                        .map((c) => (
                          <SelectItem key={c.id} value={String(c.id)}>
                            {c.code} — {c.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-full sm:w-28">
                  <Label className="text-xs">Percent</Label>
                  <Input
                    inputMode="decimal"
                    value={split.percent}
                    onChange={(e) => editSplit(index, { percent: e.target.value })}
                  />
                </div>
                <Button
                  title="Remove split"
                  size="icon"
                  variant="ghost"
                  onClick={() => setForm((p) => ({ ...p, splits: p.splits.filter((_, i) => i !== index) }))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <div className="flex items-center justify-between gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setForm((p) => ({ ...p, splits: [...p.splits, { costCenterId: "", percent: "" }] }))}
              >
                <Plus className="h-4 w-4 mr-1" /> Add Split
              </Button>
              <span className={"text-sm " + (percentTotal.gt(100) ? "text-destructive" : "text-muted-foreground")}>
                Allocated {percentTotal.toFixed(4)}% · Unallocated{" "}
                {percentTotal.gte(0)
                  ? Decimal.max(new Decimal(0), new Decimal(100).minus(percentTotal)).toFixed(4)
                  : "—"}
                %
              </span>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cost-center-rule-reason">Change Reason</Label>
            <Input
              id="cost-center-rule-reason"
              maxLength={500}
              value={form.reason}
              onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
            />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button disabled={!valid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : "Save Automatic Rule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
