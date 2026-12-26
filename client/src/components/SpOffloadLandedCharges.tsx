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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadCatalog, offloadText } from "@/i18n/catalog/offload";

export function fmt2(v: string | number | null | undefined) {
  const n = parseFloat(String(v ?? "0"));
  return isNaN(n) ? "$0.00" : formatUsd(n, 2);
}

const CHARGE_TYPES = [
  {
    value: "prepaid_used",
    get label() {
      return offloadText("offload.prepaidUsed");
    },
  },
  {
    value: "paid_now",
    get label() {
      return offloadText("offload.paidNowCashBank");
    },
  },
  {
    value: "unpaid_payable",
    get label() {
      return offloadText("offload.unpaidPayableAccrual");
    },
  },
  {
    value: "invoice_freight",
    get label() {
      return offloadText("offload.invoiceFreightCostClearing");
    },
  },
  {
    value: "other",
    get label() {
      return offloadText("offload.otherAnyAccount");
    },
  },
  {
    value: "parent_agent",
    get label() {
      return offloadText("offload.agentViaHadiL");
    },
  },
];

const TYPE_TRIGGER = {
  get "aria-label"() {
    return offloadText("offload.type");
  },
  className: "h-8 text-xs mt-1",
};
const PREPAID_TRIGGER = {
  get "aria-label"() {
    return offloadText("offload.prepaid");
  },
  className: "h-8 text-xs",
};

export function SpOffloadLandedCharges({
  costs,
  sp,
  container,
}: {
  costs: ReturnType<typeof deriveSpOffloadDialogView>;
  sp: ReturnType<typeof useSpOffloadDialogModel>;
  container: SpOffloadContainer;
}) {
  const { t: mt } = useModuleTranslation(offloadCatalog);
  return (
    <div className="space-y-3">
      <SpAddChargeSection costs={costs} />

      {costs.invoiceCharges.length > 0 && (
        <div className="rounded-md border border-border bg-muted/30 p-3 space-y-1" data-testid="sp-invoice-charges">
          <p className="text-xs font-medium text-muted-foreground">
            {sp.freshStartOtw ? mt("offload.alreadyIncludedGoodsOtw") : mt("offload.containerInvoice")}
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
        <p className="text-sm text-muted-foreground py-2">{mt("offload.noChargesAllStock")}</p>
      )}

      {sp.chargeLines.map((charge, idx) => (
        <div
          key={idx}
          className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-start p-3 border border-border rounded-md bg-muted/20"
        >
          {/* Charge type */}
          <div className="col-span-2 sm:col-span-4">
            <Label className="text-xs">{mt("offload.type")}</Label>
            <Select value={charge.chargeType} onValueChange={(v) => costs.updateCharge(idx, "chargeType", v)}>
              <SelectTrigger {...TYPE_TRIGGER} data-testid={`select-sp-charge-type-${idx}`}>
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
            <Label className="text-xs">{mt("offload.description")}</Label>
            <Input
              value={charge.description}
              onChange={(e) => costs.updateCharge(idx, "description", e.target.value)}
              placeholder={mt("offload.eGPortFees")}
              className="h-8 text-xs mt-1"
              data-testid={`input-sp-charge-desc-${idx}`}
            />
          </div>

          {/* Amount */}
          <div className="col-span-1 sm:col-span-2">
            <Label className="text-xs">{mt("offload.amountUsd")}</Label>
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
            <Label className="text-xs">
              {charge.chargeType === "parent_agent" ? mt("offload.agent") : mt("offload.creditAccount")}
            </Label>
            <div className="mt-1">
              {charge.chargeType === "prepaid_used" ? (
                <Select
                  value={charge.prepaidChargeId}
                  onValueChange={(v) => costs.updateCharge(idx, "prepaidChargeId", v)}
                >
                  <SelectTrigger {...PREPAID_TRIGGER} data-testid={`select-sp-charge-prepaid-${idx}`}>
                    <SelectValue placeholder={mt("offload.selectPrepaid")} />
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
                  placeholder={mt("offload.selectBank")}
                  testId={`select-sp-charge-bank-${idx}`}
                  className="h-8 text-xs"
                />
              ) : charge.chargeType === "unpaid_payable" || charge.chargeType === "other" ? (
                <UnifiedAccountPicker
                  value={charge.creditLedgerAccountId}
                  onChange={(v) => costs.updateCharge(idx, "creditLedgerAccountId", v)}
                  options={sp.ledgerAccounts.map((a) => ({ value: String(a.id), name: a.name }))}
                  placeholder={mt("offload.selectAccount")}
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
                  placeholder={mt("offload.selectAgent")}
                  testId={`select-sp-charge-agent-${idx}`}
                  className="h-8 text-xs"
                />
              ) : (
                <div className="h-8 flex items-center px-1">
                  <Badge variant="secondary" className="text-xs">
                    {mt("offload.autoCostClearing")}
                  </Badge>
                </div>
              )}
            </div>
          </div>

          {/* Remove */}
          <div className="col-span-1 justify-self-end sm:col-span-1 flex items-end justify-end pb-0.5">
            <Button
              aria-label={mt("offload.remove")}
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

function SpAddChargeSection({ costs }: { costs: ReturnType<typeof deriveSpOffloadDialogView> }) {
  const { t: mt } = useModuleTranslation(offloadCatalog);
  return (
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <div>
        <p className="text-sm font-medium">{mt("offload.landedCharges")}</p>
        <p className="text-xs text-muted-foreground">{mt("offload.addedBaseCostCompute")}</p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={costs.addCharge} data-testid="button-sp-add-charge">
        <Plus className="h-3.5 w-3.5 me-1" />
        {mt("offload.addCharge")}
      </Button>
    </div>
  );
}
