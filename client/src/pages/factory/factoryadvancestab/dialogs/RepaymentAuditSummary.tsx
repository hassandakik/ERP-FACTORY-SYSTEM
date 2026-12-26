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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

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
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        <div className="rounded-md bg-muted/40 px-3 py-2 text-center">
          <p className="text-xs text-muted-foreground mb-1">{t("factory-payroll.totalAdvances")}</p>
          <p className="font-bold">{summary.total}</p>
        </div>
        <div className="rounded-md bg-success-soft px-3 py-2 text-center">
          <p className="text-xs text-muted-foreground mb-1">{t("factory-payroll.alreadyOk")}</p>
          <p className="font-bold text-success-soft-foreground">{summary.ok}</p>
        </div>
        <div className="rounded-md bg-warning-soft px-3 py-2 text-center">
          <p className="text-xs text-muted-foreground mb-1">{t("factory-payroll.missingVoucher")}</p>
          <p className="font-bold text-warning-soft-foreground">{summary.missingVoucher}</p>
        </div>
        <div className="rounded-md bg-destructive-soft px-3 py-2 text-center">
          <p className="text-xs text-muted-foreground mb-1">{t("factory-payroll.noRecord")}</p>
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
                {t("factory-payroll.defaultCashAccount")} <span className="text-destructive">*</span>
              </Label>
              <UnifiedAccountPicker
                options={(cashAccounts || []).map((account) => ({
                  value: String(account.id),
                  name: account.name,
                }))}
                value={repayAuditForm.cashAccountId}
                onChange={(v) => setRepayAuditForm((p) => ({ ...p, cashAccountId: v }))}
                placeholder={t("factory-payroll.selectCashAccount2")}
                testId={"select-audit-cash-account"}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="audit-repayment-date">
                {t("factory-payroll.defaultRepaymentDate")} <span className="text-destructive">*</span>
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
          <p className="text-xs text-muted-foreground -mt-2">{t("factory-payroll.usedForEntriesThat")}</p>

          {repayAuditForm.cashAccountId && (
            <RepaymentAuditPostingImpact auditCashBalance={auditCashBalance} missingTotal={missingTotal} />
          )}

          <div className="border rounded-md overflow-hidden">
            <div className="grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-3 px-4 py-2 text-xs font-medium text-muted-foreground bg-muted/20">
              <span>{t("factory-payroll.workerAdvanceDate")}</span>
              <span className="text-end">{t("factory-payroll.amount")}</span>
              <span className="text-end">{t("factory-payroll.missing")}</span>
              <span>{t("factory-payroll.case")}</span>
              <span>{t("factory-payroll.status")}</span>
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
                          {a.caseType === "missing_voucher" ? t("factory-payroll.caseA") : t("factory-payroll.caseB")}
                        </Badge>
                        <AlertCircle className="h-4 w-4 text-warning-soft-foreground" />
                      </div>
                    );
                  })}
                </Fragment>
              ))}
            </div>
            <div className="grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-3 px-4 py-2 text-sm font-bold bg-muted/20 border-t">
              <span>{t("factory-payroll.totalMissing")}</span>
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
              <span className="font-medium">{t("factory-payroll.caseA")}</span>{" "}
              {t("factory-payroll.repaymentRecordExistsBut")}
            </p>
            <p>
              <span className="font-medium">{t("factory-payroll.caseB")}</span>{" "}
              {t("factory-payroll.advanceMarkedPaidWith")}
            </p>
          </div>
        </>
      )}
    </div>
  );
}

function NothingMissing() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-muted-foreground">
      <CheckCircle2 className="h-8 w-8 text-success-soft-foreground" />
      <p className="text-sm font-medium">{t("factory-payroll.allRepaymentsAreFully")}</p>
      <p className="text-xs">{t("factory-payroll.everyPaidAdvanceHas")}</p>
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
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="rounded-md border overflow-hidden text-sm">
      <div className="px-4 py-2 bg-muted/20 text-xs font-medium text-muted-foreground border-b">
        {t("factory-payroll.postingImpactJournalDr")}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-x">
        <div className="px-4 py-3 text-center">
          <p className="text-xs text-muted-foreground mb-1">{t("factory-payroll.cashAccountBalance")}</p>
          <p className="font-mono font-bold">
            {auditCashBalance ? <ViewUsd value={parseFloat(auditCashBalance.balance)} /> : "…"}
          </p>
          <p className="text-xs text-muted-foreground mt-1">{t("factory-payroll.noChange")}</p>
        </div>
        <div className="px-4 py-3 text-center">
          <p className="text-xs text-muted-foreground mb-1">{t("factory-payroll.factoryWorkerAdvances")}</p>
          <p className="font-mono font-bold text-success-soft-foreground">
            −<ViewUsd value={missingTotal} />
          </p>
          <p className="text-xs text-muted-foreground mt-1">{t("factory-payroll.decreasesCr")}</p>
        </div>
        <div className="px-4 py-3 text-center">
          <p className="text-xs text-muted-foreground mb-1">{t("factory-payroll.workersSalaryPayable")}</p>
          <p className="font-mono font-bold text-warning-soft-foreground">
            −<ViewUsd value={missingTotal} />
          </p>
          <p className="text-xs text-muted-foreground mt-1">{t("factory-payroll.decreasesDr")}</p>
        </div>
      </div>
    </div>
  );
}
