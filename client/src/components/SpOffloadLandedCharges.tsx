import { ViewUsd, ViewUsdText } from "@/components/ViewUsd";
// Extracted from ./SpOffloadDialog.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2 } from "lucide-react";
import { formatUsd } from "@/lib/moneyDisplay";
import type { SpOffloadContainer } from "./spOffloadDialogTypes";
import type { deriveSpOffloadDialogView } from "./SpOffloadDialogModel";
import type { useSpOffloadDialogModel } from "./SpOffloadDialogModel";

export function fmt2(v: string | number | null | undefined) {
  const n = parseFloat(String(v ?? "0"));
  return isNaN(n) ? "$0.00" : formatUsd(n, 2);
}

const CHARGE_TYPES = [
  { value: "prepaid_used", label: "Prepaid Used" },
  { value: "paid_now", label: "Paid Now (Cash/Bank)" },
  { value: "unpaid_payable", label: "Unpaid Payable (Accrual)" },
  { value: "invoice_freight", label: "Invoice Freight (Cost Clearing)" },
  { value: "other", label: "Other (Any Account)" },
  { value: "parent_agent", label: "Agent via HADI L'SHI" },
];

export function SpOffloadLandedCharges({
  costs,
  sp,
  container,
}: {
  costs: ReturnType<typeof deriveSpOffloadDialogView>;
  sp: ReturnType<typeof useSpOffloadDialogModel>;
  container: SpOffloadContainer;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <p className="text-sm font-medium">Landed Charges</p>
          <p className="text-xs text-muted-foreground">Added to base cost to compute final unit cost</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={costs.addCharge} data-testid="button-sp-add-charge">
          <Plus className="h-3.5 w-3.5 me-1" />
          Add Charge
        </Button>
      </div>

      {costs.invoiceCharges.length > 0 && (
        <div className="rounded-md border border-border bg-muted/30 p-3 space-y-1" data-testid="sp-invoice-charges">
          <p className="text-xs font-medium text-muted-foreground">
            {sp.freshStartOtw
              ? "Already included in Goods OTW — allocated into stock cost once on offload"
              : "From the container invoice — added automatically (Cr Cost Clearing)"}
          </p>
          {costs.invoiceCharges.map((c) => (
            <div key={c.kind} className="flex items-center justify-between text-xs">
              <span>{c.description}</span>
              <ViewUsdText className="tabular-nums font-medium" value={c.amountUsd} />
            </div>
          ))}
        </div>
      )}

      {sp.chargeLines.length === 0 && costs.invoiceCharges.length === 0 && (
        <p className="text-sm text-muted-foreground py-2">
          No charges — all stock cost will equal the discounted base cost.
        </p>
      )}

      {sp.chargeLines.map((charge, idx) => (
        <div
          key={idx}
          className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-start p-3 border border-border rounded-md bg-muted/20"
        >
          {/* Charge type */}
          <div className="col-span-2 sm:col-span-4">
            <Label className="text-xs">Type</Label>
            <Select value={charge.chargeType} onValueChange={(v) => costs.updateCharge(idx, "chargeType", v)}>
              <SelectTrigger
                aria-label="Type"
                className="h-8 text-xs mt-1"
                data-testid={`select-sp-charge-type-${idx}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CHARGE_TYPES.filter((t) => !sp.freshStartOtw || t.value === "paid_now").map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Description */}
          <div className="col-span-1 sm:col-span-3">
            <Label className="text-xs">Description</Label>
            <Input
              value={charge.description}
              onChange={(e) => costs.updateCharge(idx, "description", e.target.value)}
              placeholder="e.g., Port fees"
              className="h-8 text-xs mt-1"
              data-testid={`input-sp-charge-desc-${idx}`}
            />
          </div>

          {/* Amount */}
          <div className="col-span-1 sm:col-span-2">
            <Label className="text-xs">Amount (USD)</Label>
            <NumericInput
              step="0.01"
              value={charge.amountUsd}
              onChange={(e) => costs.updateCharge(idx, "amountUsd", e.target.value)}
              placeholder="0.00"
              className="h-8 text-xs mt-1"
              data-testid={`input-sp-charge-amount-${idx}`}
            />
          </div>

          {/* Credit account picker — varies by type */}
          <div className="col-span-1 sm:col-span-2">
            <Label className="text-xs">{charge.chargeType === "parent_agent" ? "Agent" : "Credit Account"}</Label>
            <div className="mt-1">
              {charge.chargeType === "prepaid_used" ? (
                <Select
                  value={charge.prepaidChargeId}
                  onValueChange={(v) => costs.updateCharge(idx, "prepaidChargeId", v)}
                >
                  <SelectTrigger
                    aria-label="Prepaid"
                    className="h-8 text-xs"
                    data-testid={`select-sp-charge-prepaid-${idx}`}
                  >
                    <SelectValue placeholder="Select prepaid" />
                  </SelectTrigger>
                  <SelectContent>
                    {(container.prepaid || []).map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.chargeType} — <ViewUsd value={p.amountPaidUsd} />
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : charge.chargeType === "paid_now" ? (
                <UnifiedAccountPicker
                  value={charge.creditBankAccountId}
                  onChange={(v) => costs.updateCharge(idx, "creditBankAccountId", v)}
                  options={(sp.statusData?.bankAccounts || []).map((a) => ({
                    value: String(a.id),
                    name: a.bankName,
                  }))}
                  placeholder={"Select bank"}
                  testId={`select-sp-charge-bank-${idx}`}
                  className="h-8 text-xs"
                />
              ) : charge.chargeType === "unpaid_payable" || charge.chargeType === "other" ? (
                <UnifiedAccountPicker
                  value={charge.creditLedgerAccountId}
                  onChange={(v) => costs.updateCharge(idx, "creditLedgerAccountId", v)}
                  options={sp.ledgerAccounts.map((a) => ({ value: String(a.id), name: a.name }))}
                  placeholder={"Select account"}
                  testId={`select-sp-charge-ledger-${idx}`}
                  className="h-8 text-xs"
                />
              ) : charge.chargeType === "parent_agent" ? (
                <UnifiedAccountPicker
                  value={charge.parentAgentAccountId}
                  onChange={(v) => costs.updateCharge(idx, "parentAgentAccountId", v)}
                  options={sp.parentAgents.map((a) => ({
                    value: String(a.ledger_account_id),
                    name: a.account_name,
                  }))}
                  placeholder={"Select agent"}
                  testId={`select-sp-charge-agent-${idx}`}
                  className="h-8 text-xs"
                />
              ) : (
                <div className="h-8 flex items-center px-1">
                  <Badge variant="secondary" className="text-xs">
                    Auto → Cost Clearing
                  </Badge>
                </div>
              )}
            </div>
          </div>

          {/* Remove */}
          <div className="col-span-1 justify-self-end sm:col-span-1 flex items-end justify-end pb-0.5">
            <Button
              aria-label="Remove"
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => costs.removeCharge(idx)}
              data-testid={`button-sp-remove-charge-${idx}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
