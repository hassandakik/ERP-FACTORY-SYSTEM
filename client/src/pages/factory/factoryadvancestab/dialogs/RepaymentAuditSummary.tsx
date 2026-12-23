import { ViewUsd } from "@/components/ViewUsd";
// Extracted from ./RepaymentAuditDialog.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Fragment } from "react";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AuditAdvance } from "../types";
import type { CashAccount } from "@/pages/factory/factoryadvancestab/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function RepaymentAuditSummary({
  summary,
  auditAdvances,
  cashAccounts,
  repayAuditForm,
  setRepayAuditForm,
  auditCashBalance,
  missingTotal,
  grouped,
  formatDate,
}: {
  summary: { total: number; ok: number; missingVoucher: number; noRepayment: number };
  auditAdvances: AuditAdvance[];
  cashAccounts: CashAccount[] | undefined;
  repayAuditForm: { cashAccountId: string; repaymentDate: string };
  setRepayAuditForm: Dispatch<SetStateAction<{ cashAccountId: string; repaymentDate: string }>>;
  auditCashBalance: { balance: string; name: string } | undefined;
  missingTotal: number;
  grouped: Record<string, AuditAdvance[]>;
  formatDate: (val: string | null | undefined) => string;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        <div className="rounded-md bg-muted/40 px-3 py-2 text-center">
          <p className="text-xs text-muted-foreground mb-1">Total Advances</p>
          <p className="font-bold">{summary.total}</p>
        </div>
        <div className="rounded-md bg-success-soft px-3 py-2 text-center">
          <p className="text-xs text-muted-foreground mb-1">Already OK</p>
          <p className="font-bold text-success-soft-foreground">{summary.ok}</p>
        </div>
        <div className="rounded-md bg-warning-soft px-3 py-2 text-center">
          <p className="text-xs text-muted-foreground mb-1">Missing Voucher</p>
          <p className="font-bold text-warning-soft-foreground">{summary.missingVoucher}</p>
        </div>
        <div className="rounded-md bg-destructive-soft px-3 py-2 text-center">
          <p className="text-xs text-muted-foreground mb-1">No Record</p>
          <p className="font-bold text-destructive-soft-foreground">{summary.noRepayment}</p>
        </div>
      </div>

      {auditAdvances.length === 0 ? (
        <NothingMissing />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>
                Default Cash Account <span className="text-destructive">*</span>
              </Label>
              <UnifiedAccountPicker
                options={(cashAccounts || []).map((account) => ({
                  value: String(account.id),
                  name: account.name,
                }))}
                value={repayAuditForm.cashAccountId}
                onChange={(v) => setRepayAuditForm((p) => ({ ...p, cashAccountId: v }))}
                placeholder={"Select cash account"}
                testId={"select-audit-cash-account"}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="audit-repayment-date">
                Default Repayment Date <span className="text-destructive">*</span>
              </Label>
              <Input
                id="audit-repayment-date"
                type="date"
                value={repayAuditForm.repaymentDate}
                onChange={(e) => setRepayAuditForm((p) => ({ ...p, repaymentDate: e.target.value }))}
                data-testid="input-audit-date"
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground -mt-2">
            Used for entries that have no existing date/account on record (No Record cases). Case A entries use their
            original repayment data.
          </p>

          {repayAuditForm.cashAccountId && (
            <RepaymentAuditPostingImpact auditCashBalance={auditCashBalance} missingTotal={missingTotal} />
          )}

          <div className="border rounded-md overflow-hidden">
            <div className="grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-3 px-4 py-2 text-xs font-medium text-muted-foreground bg-muted/20">
              <span>Worker / Advance Date</span>
              <span className="text-end">Amount</span>
              <span className="text-end">Missing</span>
              <span>Case</span>
              <span>Status</span>
            </div>
            <div className="divide-y max-h-64 overflow-y-auto">
              {Object.entries(grouped).map(([workerName, wAdvances]) => (
                <Fragment key={workerName}>
                  <div className="px-4 py-1.5 bg-muted/30 text-xs font-semibold text-muted-foreground">
                    {workerName}
                  </div>
                  {wAdvances.map((a) => {
                    const missingAmt =
                      a.caseType === "missing_voucher"
                        ? a.missingVoucherRepayments.reduce(
                            (sum, repayment) => sum + parseFloat(repayment.amount || "0"),
                            0
                          )
                        : parseFloat(a.amount || "0");
                    return (
                      <div
                        key={a.id}
                        className="grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-3 px-4 py-2 text-sm items-center"
                        data-testid={`row-audit-${a.id}`}
                      >
                        <span className="text-xs text-muted-foreground ps-2">{formatDate(a.advanceDate)}</span>
                        <span className="font-mono text-end text-xs">
                          <ViewUsd value={a.amount} />
                        </span>
                        <span className="font-mono text-end font-medium">
                          <ViewUsd value={missingAmt} />
                        </span>
                        <Badge variant="outline" className="text-xs">
                          {a.caseType === "missing_voucher" ? "Case A" : "Case B"}
                        </Badge>
                        <AlertCircle className="h-4 w-4 text-warning-soft-foreground" />
                      </div>
                    );
                  })}
                </Fragment>
              ))}
            </div>
            <div className="grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-3 px-4 py-2 text-sm font-bold bg-muted/20 border-t">
              <span>Total Missing</span>
              <span></span>
              <span className="font-mono text-end">
                <ViewUsd value={missingTotal} />
              </span>
              <span></span>
              <span></span>
            </div>
          </div>

          <div className="text-xs text-muted-foreground space-y-0.5">
            <p>
              <span className="font-medium">Case A</span> — repayment record exists but voucher was deleted. Will
              re-create the DR Cash / CR Advances voucher.
            </p>
            <p>
              <span className="font-medium">Case B</span> — advance marked paid with no repayment record. Will create
              both the repayment record and the voucher.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

function NothingMissing() {
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-muted-foreground">
      <CheckCircle2 className="h-8 w-8 text-success-soft-foreground" />
      <p className="text-sm font-medium">All repayments are fully accounted for</p>
      <p className="text-xs">Every paid advance has matching voucher entries on the cash account.</p>
    </div>
  );
}

function RepaymentAuditPostingImpact({
  auditCashBalance,
  missingTotal,
}: {
  auditCashBalance: { balance: string; name: string } | undefined;
  missingTotal: number;
}) {
  return (
    <div className="rounded-md border overflow-hidden text-sm">
      <div className="px-4 py-2 bg-muted/20 text-xs font-medium text-muted-foreground border-b">
        Posting Impact — Journal: DR Factory Workers Salary Payable / CR Factory Worker Advances
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-x">
        <div className="px-4 py-3 text-center">
          <p className="text-xs text-muted-foreground mb-1">Cash Account Balance</p>
          <p className="font-mono font-bold">
            {auditCashBalance ? <ViewUsd value={parseFloat(auditCashBalance.balance)} /> : "…"}
          </p>
          <p className="text-xs text-muted-foreground mt-1">No change</p>
        </div>
        <div className="px-4 py-3 text-center">
          <p className="text-xs text-muted-foreground mb-1">Factory Worker Advances</p>
          <p className="font-mono font-bold text-success-soft-foreground">
            −<ViewUsd value={missingTotal} />
          </p>
          <p className="text-xs text-muted-foreground mt-1">Decreases (CR)</p>
        </div>
        <div className="px-4 py-3 text-center">
          <p className="text-xs text-muted-foreground mb-1">Workers Salary Payable</p>
          <p className="font-mono font-bold text-warning-soft-foreground">
            −<ViewUsd value={missingTotal} />
          </p>
          <p className="text-xs text-muted-foreground mt-1">Decreases (DR)</p>
        </div>
      </div>
    </div>
  );
}
