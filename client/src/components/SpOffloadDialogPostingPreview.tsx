// Extracted from ./SpOffloadDialog.tsx
import { Badge } from "@/components/ui/badge";
import { FileText, TrendingDown, TrendingUp, Building2 } from "lucide-react";
import { ViewUsd, ViewUsdText } from "@/components/ViewUsd";
import type { SpOffloadDialogProps } from "./SpOffloadDialog";
import type { SpOffloadDialogModel, SpOffloadDialogView } from "./SpOffloadDialogModel";

export function SpOffloadDialogPostingPreview({
  sp,
  costs,
  container,
}: {
  sp: SpOffloadDialogModel;
  costs: SpOffloadDialogView;
  container: NonNullable<SpOffloadDialogProps["container"]>;
}) {
  return (
    <>
      {sp.freshStartOtw ? (
        <FreshStartOffloadPreview costs={costs} />
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-sm font-medium">Accounting Preview</p>
              <p className="text-xs text-muted-foreground">
                {costs.agentCharges.length > 0
                  ? "Three journal vouchers will be created: two in SP Test Co, one in HADI L'SHI"
                  : "Two journal vouchers will be created on confirm"}
              </p>
            </div>
          </div>

          {/* Voucher A: OTW Reversal */}
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <TrendingDown className="h-3.5 w-3.5 text-muted-foreground" />
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Voucher A — Goods OTW Reversal (SP Test Co)
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/20 p-3 space-y-1">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs text-muted-foreground font-medium pb-1 border-b border-border/40">
                <span className="min-w-0 wrap-anywhere">Account</span>
                <span className="text-end">Dr / Cr</span>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs py-0.5">
                <span className="min-w-0 wrap-anywhere font-medium">
                  {costs.otwClrAcct?.name ?? "Goods OTW Clearing"}{" "}
                  <Badge variant="secondary" className="text-xs ms-1">
                    Dr
                  </Badge>
                </span>
                <ViewUsdText className="text-end tabular-nums font-semibold" value={costs.invoiceTotal} />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs py-0.5 text-muted-foreground">
                <span className="min-w-0 wrap-anywhere ps-4">{costs.otwAcct?.name ?? "Goods OTW"} (Cr)</span>
                <ViewUsdText className="text-end tabular-nums" value={costs.invoiceTotal} />
              </div>
            </div>
          </div>

          {/* Voucher B: Stock Creation */}
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-muted-foreground" />
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Voucher B — Stock Creation (SP Test Co)
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/20 p-3 space-y-1">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs text-muted-foreground font-medium pb-1 border-b border-border/40">
                <span className="min-w-0 wrap-anywhere">Account</span>
                <span className="text-end">Dr / Cr</span>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs py-0.5">
                <span className="min-w-0 wrap-anywhere font-medium">
                  {costs.stockAcct?.name ?? "SP Stock on Floor"}{" "}
                  <Badge variant="secondary" className="text-xs ms-1">
                    Dr
                  </Badge>
                </span>
                <ViewUsdText className="text-end tabular-nums font-semibold" value={costs.totalFinalCost} />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs py-0.5 text-muted-foreground">
                <span className="min-w-0 wrap-anywhere ps-4">
                  {costs.costClrAcct?.name ?? "SP Cost Clearing"} — base supplier cost (Cr)
                </span>
                <ViewUsdText className="text-end tabular-nums" value={costs.totalBaseCost} />
              </div>
              {costs.invoiceCharges.map((c) => (
                <div
                  key={c.kind}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs py-0.5 text-muted-foreground"
                >
                  <span className="min-w-0 wrap-anywhere ps-4">
                    {costs.costClrAcct?.name ?? "Cost Clearing"} (Cr) — {c.description}
                  </span>
                  <ViewUsdText className="text-end tabular-nums" value={c.amountUsd} />
                </div>
              ))}
              {costs.activeCharges.map((c, idx) => {
                const amt = parseFloat(c.amountUsd || "0");
                const creditLabel = chargeCreditLabel(c, sp, costs, container);
                return (
                  <div
                    key={idx}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs py-0.5 text-muted-foreground"
                  >
                    <span className="min-w-0 wrap-anywhere ps-4">
                      {creditLabel} (Cr){c.description ? ` — ${c.description}` : ""}
                    </span>
                    <ViewUsdText className="text-end tabular-nums" value={amt} />
                  </div>
                );
              })}
              {costs.activeCharges.length === 0 && costs.invoiceCharges.length === 0 && (
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs py-0.5 text-muted-foreground">
                  <span className="min-w-0 wrap-anywhere ps-4">No landed charges — Cr equals base cost only</span>
                  <span className="text-end tabular-nums">—</span>
                </div>
              )}
            </div>
          </div>

          {/* Voucher C: HADI L'SHI Agent Journal — only if agent charges exist */}
          {costs.agentCharges.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  Voucher C — Agent Charges (HADI L'SHI)
                </p>
              </div>
              <div className="rounded-md border border-border bg-muted/20 p-3 space-y-1">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs text-muted-foreground font-medium pb-1 border-b border-border/40">
                  <span className="min-w-0 wrap-anywhere">Account</span>
                  <span className="text-end">Dr / Cr</span>
                </div>
                {costs.agentCharges.map((c, idx) => {
                  const agent = sp.parentAgents.find((x) => String(x.ledger_account_id) === c.parentAgentAccountId);
                  return (
                    <div key={idx} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs py-0.5">
                      <span className="min-w-0 wrap-anywhere font-medium">
                        {agent?.account_name ?? "Agent Account"}{" "}
                        <Badge variant="secondary" className="text-xs ms-1">
                          Dr
                        </Badge>
                        {c.description ? <span className="text-muted-foreground ms-1">— {c.description}</span> : null}
                      </span>
                      <span className="text-end tabular-nums font-semibold">
                        <ViewUsd value={parseFloat(c.amountUsd || "0")} />
                      </span>
                    </div>
                  );
                })}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs py-0.5 text-muted-foreground border-t border-border/40 pt-1 mt-1">
                  <span className="min-w-0 wrap-anywhere ps-4">
                    {costs.hadiIcAcct?.name ?? "SP Test Co — Intercompany"} (Cr)
                    <Badge variant="outline" className="text-xs ms-1">
                      excluded from Net Position
                    </Badge>
                  </span>
                  <ViewUsdText className="text-end tabular-nums" value={costs.totalAgentCharges} />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
function FreshStartOffloadPreview({ costs }: { costs: SpOffloadDialogView }) {
  return (
    <div
      className="rounded-md border border-border bg-muted/20 p-3 space-y-2"
      data-testid="fresh-start-phase8-offload-preview"
    >
      <p className="text-sm font-medium">Golden Coast Phase 8 — Accounting Preview</p>
      <p className="text-xs text-muted-foreground">
        One balanced journal transfers the existing Goods OTW amount into stock. Invoice freight and discount are
        already included; no supplier or clearing charge is created again.
      </p>
      <div className="flex justify-between text-sm">
        <span>Dr Stock on Floor</span>
        <ViewUsdText as="strong" value={costs.totalFinalCost} />
      </div>
      <div className="flex justify-between text-sm">
        <span>Cr Goods OTW</span>
        <ViewUsdText as="strong" value={costs.invoiceTotal} />
      </div>
      {costs.activeCharges.length > 0 && (
        <div className="flex justify-between text-sm">
          <span>Cr selected bank — additional charges only</span>
          <strong>
            <ViewUsd value={costs.activeCharges.reduce((sum, charge) => sum + Number(charge.amountUsd), 0)} />
          </strong>
        </div>
      )}
    </div>
  );
}
function chargeCreditLabel(
  c: SpOffloadDialogView["activeCharges"][number],
  sp: SpOffloadDialogModel,
  costs: SpOffloadDialogView,
  container: NonNullable<SpOffloadDialogProps["container"]>
) {
  if (c.chargeType === "prepaid_used") {
    const p = (container.prepaid || []).find((x) => String(x.id) === c.prepaidChargeId);
    const label = costs.prepaidAcct?.name ?? "SP Prepaid Charges";
    const buildLabelCharge = () => p ? `${label} — ${p.chargeType}` : label;
    return buildLabelCharge();
  }
  if (c.chargeType === "paid_now") {
    const bank = (sp.statusData?.bankAccounts || []).find((x) => String(x.id) === c.creditBankAccountId);
    const buildBankNameBankAccount = () => bank ? bank.bankName : "Bank Account";
    return buildBankNameBankAccount();
  }
  if (c.chargeType === "unpaid_payable" || c.chargeType === "other") {
    const account = sp.ledgerAccounts.find((x) => String(x.id) === c.creditLedgerAccountId);
    return account ? String(account.name) : "Ledger Account";
  }
  if (c.chargeType === "parent_agent") {
    const label = costs.prepaidExpAcct?.name ?? "Prepaid Expenses";
    const agent = sp.parentAgents.find((x) => String(x.ledger_account_id) === c.parentAgentAccountId);
    return agent ? `${label} (via ${agent.account_name})` : label;
  }
  return `${costs.costClrAcct?.name ?? "Cost Clearing"} — freight`;
}
