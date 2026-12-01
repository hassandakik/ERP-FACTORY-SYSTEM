// Extracted from ./FactoryInvoiceChargesCard.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pencil } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FactoryInvoiceDetailPageModel } from "./FactoryInvoiceDetailPageModel";

/** Add-charge form (or its "Add Charge" toggle) shown under a finalized invoice's charges. */
export function FactoryInvoiceAddChargeSection({
  m,
  postingAccounts,
}: {
  m: FactoryInvoiceDetailPageModel;
  postingAccounts: Array<{ id: number; name: string }>;
}) {
  return (
    <div className="mt-3 pt-3 border-t print:hidden">
      {m.showAddCharge ? (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Input
              placeholder="Charge name"
              value={m.newChargeName}
              onChange={(e) => m.setNewChargeName(e.target.value)}
              className="text-sm"
              data-testid="input-new-charge-name"
            />
            <Input
              type="number"
              placeholder="Amount"
              value={m.newChargeAmount}
              onChange={(e) => m.setNewChargeAmount(e.target.value)}
              className="text-sm font-mono"
              data-testid="input-new-charge-amount"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Select value={m.newChargeType} onValueChange={m.setNewChargeType}>
              <SelectTrigger className="text-sm" data-testid="select-new-charge-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="FREIGHT">Freight</SelectItem>
                <SelectItem value="CLEARANCE">Clearance</SelectItem>
                <SelectItem value="OTHER">Other</SelectItem>
              </SelectContent>
            </Select>
            <UnifiedAccountPicker
              options={postingAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
              value={m.newChargeLedgerId}
              onChange={m.setNewChargeLedgerId}
              placeholder={"Ledger account..."}
              testId={"select-new-charge-ledger"}
              className="text-sm"
            />
          </div>
          <p className="text-xs text-muted-foreground">Saving will immediately post an accounting voucher.</p>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="default"
              disabled={
                m.addChargeMutation.isPending || !m.newChargeName.trim() || !m.newChargeAmount || !m.newChargeLedgerId
              }
              onClick={() => {
                const amt = parseFloat(m.newChargeAmount);
                if (isNaN(amt) || amt <= 0) return;
                m.addChargeMutation.mutate({
                  name: m.newChargeName.trim(),
                  amount: amt,
                  chargeType: m.newChargeType,
                  ledgerAccountId: m.newChargeLedgerId ? parseInt(m.newChargeLedgerId) : null,
                });
              }}
              data-testid="button-save-new-charge"
            >
              {m.addChargeMutation.isPending ? "Saving..." : "Save Charge"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                m.setShowAddCharge(false);
                m.setNewChargeName("");
                m.setNewChargeAmount("");
                m.setNewChargeType("FREIGHT");
                m.setNewChargeLedgerId("");
              }}
              data-testid="button-cancel-new-charge"
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          className="text-xs"
          onClick={() => m.setShowAddCharge(true)}
          data-testid="button-add-charge"
        >
          <Pencil className="h-3 w-3 mr-1" />
          Add Charge
        </Button>
      )}
    </div>
  );
}
