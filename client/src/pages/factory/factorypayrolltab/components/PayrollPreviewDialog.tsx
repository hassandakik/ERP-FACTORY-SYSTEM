import type { PreviewWorkerRow } from "../types";
// Extracted from ./PayrollRunDialogs.tsx
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { X } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { queryClient } from "@/lib/queryClient";
import type { FactoryPayrollState } from "../useFactoryPayroll";
import { PayrollPreviewAdvancesSection } from "./PayrollPreviewAdvancesSection";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";

export function PayrollPreviewDialog({ payroll }: { payroll: FactoryPayrollState }) {
  const { t, tNode } = useModuleTranslation(factoryCatalog);

  const formatUsd = useDisplayUsdFormatter();
  return (
    <Dialog open={payroll.previewOpen} onOpenChange={payroll.setPreviewOpen}>
      <DialogContent className="max-w-4xl flex flex-col max-h-[90vh]" data-testid="dialog-preview-payroll">
        <DialogHeader className="shrink-0">
          <DialogTitle>{t("factory.payrollPreviewDialog.payrollPreview")}</DialogTitle>
          <DialogDescription>
            {tNode("factory.payrollPreviewDialog.workersToNetTotal", {
              count: payroll.previewRows.length,
              periodStart: payroll.runForm.periodStart,
              periodEnd: payroll.runForm.periodEnd,
            })}
            {payroll.previewRows
              .reduce((s, r) => {
                const monthlyRate = parseFloat(payroll.transportOverrides[r.id] ?? r.transportMonthly.toFixed(2));
                const hasAtt =
                  !!r.machineAttendanceFingerprint ||
                  r.presentDates.length > 0 ||
                  r.absentDates.length > 0 ||
                  r.halfDayDates.length > 0;
                const prorated =
                  hasAtt && r.totalWorkingDays > 0 ? (r.presentDays / r.totalWorkingDays) * monthlyRate : monthlyRate;
                return (
                  s +
                  r.base +
                  r.bonus +
                  (r.overtimePay ?? 0) +
                  prorated -
                  parseFloat(payroll.advanceOverrides[r.id] || "0") -
                  (r.pendingDeductions || 0)
                );
              }, 0)
              .toFixed(2)}
          </DialogDescription>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto space-y-2 min-h-0">
          {payroll.previewRows.map((r) => {
            const hasAtt =
              !!r.machineAttendanceFingerprint ||
              r.presentDates.length > 0 ||
              r.absentDates.length > 0 ||
              r.halfDayDates.length > 0;
            const deductAmt = parseFloat(payroll.advanceOverrides[r.id] || "0");
            const monthlyRate = parseFloat(payroll.transportOverrides[r.id] ?? r.transportMonthly.toFixed(2));
            const proratedTransport = calculateProratedTransport(hasAtt, r, monthlyRate);
            const salaryDeductions = r.pendingDeductions || 0;
            const computedNet =
              r.base + r.bonus + (r.overtimePay ?? 0) + proratedTransport - deductAmt - salaryDeductions;
            const isExpanded = payroll.expandedAdvanceWorkers.has(r.id);
            const renderNumericInput = () => (
              <div className="flex flex-wrap items-center gap-3 text-sm font-mono ms-auto">
                <span className="text-muted-foreground">
                  {tNode("factory.payrollPreviewDialog.base", { base: formatUsd(r.base, 2) })}
                </span>
                {r.machineAttendanceFingerprint && (
                  <span className="text-muted-foreground">
                    {tNode("factory.payrollPreviewDialog.approvedHOtH", {
                      value: ((r.machineRegularMinutes ?? 0) / 60).toFixed(2),
                      value2: ((r.machineOvertimeMinutes ?? 0) / 60).toFixed(2),
                      overtimePay: formatUsd(r.overtimePay ?? 0, 2),
                    })}
                  </span>
                )}
                {r.bonus > 0 && (
                  <span className="text-muted-foreground">
                    {tNode("factory.payrollPreviewDialog.bonus", { bonus: formatUsd(r.bonus, 2) })}
                  </span>
                )}
                {r.transportMonthly > 0 && (
                  <span className="text-muted-foreground flex flex-wrap items-center gap-1">
                    <span>Transport/mo:</span>
                    <NumericInput
                      step="0.01"
                      min="0"
                      value={payroll.transportOverrides[r.id] ?? r.transportMonthly.toFixed(2)}
                      onChange={(e) => payroll.setTransportOverrides((prev) => ({ ...prev, [r.id]: e.target.value }))}
                      className="w-20 h-6 text-xs font-mono px-1"
                      data-testid={`input-transport-${r.id}`}
                    />
                    {hasAtt && r.totalWorkingDays > 0 && (
                      <span className="text-xs text-warning-soft-foreground font-mono whitespace-nowrap">
                        {r.presentDays % 1 === 0 ? r.presentDays.toFixed(0) : r.presentDays}/{r.totalWorkingDays}d
                        {" = "}
                        {formatUsd(proratedTransport, 2)}
                      </span>
                    )}
                  </span>
                )}
                <span className="font-semibold">
                  {tNode("factory.payrollPreviewDialog.net", { computedNet: formatUsd(computedNet, 2) })}
                </span>
              </div>
            );
            return (
              <div key={r.id} className="border rounded-md" data-testid={`row-preview-${r.id}`}>
                {/* Main worker row */}
                <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{r.name}</p>
                    {r.position && <p className="text-xs text-muted-foreground">{r.position}</p>}
                  </div>
                  {/* Attendance */}
                  <div className="flex items-center gap-2 text-xs">
                    {hasAtt ? (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-auto py-0.5 px-2 font-mono text-success-soft-foreground"
                          onClick={() =>
                            payroll.setAttendanceDetail({
                              name: r.name,
                              presentDates: r.presentDates,
                              absentDates: r.absentDates,
                              halfDayDates: r.halfDayDates,
                            })
                          }
                          data-testid={`button-present-${r.id}`}
                        >
                          {r.presentDays % 1 === 0 ? r.presentDays.toFixed(0) : r.presentDays}
                          {t("factory.payrollPreviewDialog.dPresent")}
                        </Button>
                        {r.absentDays > 0 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-auto py-0.5 px-2 font-mono text-destructive-soft-foreground"
                            onClick={() =>
                              payroll.setAttendanceDetail({
                                name: r.name,
                                presentDates: r.presentDates,
                                absentDates: r.absentDates,
                                halfDayDates: r.halfDayDates,
                              })
                            }
                            data-testid={`button-absent-${r.id}`}
                          >
                            {r.absentDays % 1 === 0 ? r.absentDays.toFixed(0) : r.absentDays}
                            {t("factory.payrollPreviewDialog.dAbsent")}
                          </Button>
                        )}
                      </>
                    ) : (
                      <span className="text-muted-foreground">{t("factory.payrollPreviewDialog.noAttendance")}</span>
                    )}
                  </div>
                  {/* Salary breakdown */}
                  {renderNumericInput()}
                </div>
                {/* Salary Deductions section */}
                {salaryDeductions > 0 && (
                  <div className="border-t bg-red-50/50 dark:bg-red-950/20 px-3 py-2 space-y-1">
                    {(r.pendingDeductionRecords || []).map((ded) => (
                      <div key={ded.id} className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs text-muted-foreground">
                          {t("factory.payrollPreviewDialog.salaryDeduction")}
                        </span>
                        <span className="text-sm font-mono font-semibold text-destructive">
                          -{formatUsd(parseFloat(ded.amount), 2)}
                        </span>
                        {ded.reason && <span className="text-xs text-muted-foreground">· {ded.reason}</span>}
                        <span className="text-xs text-muted-foreground italic">
                          {t("factory.payrollPreviewDialog.pendingAppliedAtGeneration")}
                        </span>
                        {payroll.canChangeExistingRecords && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-5 w-5 text-destructive"
                            title={t("factory.payrollPreviewDialog.removeThisDeduction")}
                            data-testid={`button-delete-deduction-${ded.id}`}
                            onClick={voidAsync(async (e) => {
                              e.stopPropagation();
                              try {
                                const res = await fetch(`/api/factory/workers/${r.id}/deductions/${ded.id}`, {
                                  method: "DELETE",
                                  credentials: "include",
                                });
                                if (!res.ok) {
                                  const err = await res.json();
                                  payroll.toast({
                                    title: t("factory.payrollPreviewDialog.failedToRemoveDeduction"),
                                    description: err.message,
                                    variant: "destructive",
                                  });
                                } else {
                                  void queryClient.invalidateQueries({ queryKey: ["/api/factory/payrolls/preview"] });
                                }
                              } catch {
                                payroll.toast({
                                  title: t("factory.payrollPreviewDialog.failedToRemoveDeduction"),
                                  variant: "destructive",
                                });
                              }
                            })}
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Advances section */}
                {r.totalAdvanceBalance > 0 && (
                  <PayrollPreviewAdvancesSection payroll={payroll} r={r} isExpanded={isExpanded} />
                )}

                <PayrollPreviewLoans r={r} />
              </div>
            );
          })}
        </div>
        <DialogFooter className="shrink-0">
          <Button variant="outline" onClick={() => payroll.setPreviewOpen(false)}>
            {t("factory.payrollPreviewDialog.back")}
          </Button>
          <ExportButton
            kind="excel"
            variant="outline"
            onClick={voidAsync(async () => {
              try {
                const exportRows = payroll.previewRows.map((r) => {
                  const mRate = parseFloat(payroll.transportOverrides[r.id] ?? r.transportMonthly.toFixed(2));
                  const rHasAtt =
                    !!r.machineAttendanceFingerprint ||
                    r.presentDates.length > 0 ||
                    r.absentDates.length > 0 ||
                    r.halfDayDates.length > 0;
                  const transportPaid =
                    rHasAtt && r.totalWorkingDays > 0 ? (r.presentDays / r.totalWorkingDays) * mRate : mRate;
                  const advanceDeduction = parseFloat(payroll.advanceOverrides[r.id] || "0");
                  const salaryDeduction = r.pendingDeductions || 0;
                  const net =
                    r.base + r.bonus + (r.overtimePay ?? 0) + transportPaid - advanceDeduction - salaryDeduction;
                  return {
                    employeeCode: r.employeeCode || null,
                    name: r.name,
                    position: r.position || null,
                    presentDays: r.presentDays,
                    totalWorkingDays: r.totalWorkingDays,
                    absentDays: r.absentDays,
                    base: r.base,
                    bonus: r.bonus,
                    overtimePay: r.overtimePay ?? 0,
                    transportMonthly: mRate,
                    transportPaid,
                    salaryDeduction,
                    advanceDeduction,
                    net,
                  };
                });
                await downloadFromUrl("/api/factory/payrolls/preview-excel", {
                  method: "POST",
                  body: {
                    periodStart: payroll.runForm.periodStart,
                    periodEnd: payroll.runForm.periodEnd,
                    rows: exportRows,
                  },
                  fileName: exportFileName("payroll", "xlsx", {
                    from: payroll.runForm.periodStart,
                    to: payroll.runForm.periodEnd,
                  }),
                });
              } catch (error) {
                payroll.toast({
                  title: t("factory.payrollPreviewDialog.exportFailed"),
                  description: error instanceof Error ? error.message : "Please try again.",
                  variant: "destructive",
                });
              }
            })}
            data-testid="button-export-payroll-excel"
          />
          {payroll.canChangeExistingRecords && (
            <Button
              onClick={() => payroll.generateMutation.mutate()}
              disabled={payroll.generateMutation.isPending || payroll.previewRows.length === 0}
              data-testid="button-confirm-payroll"
            >
              {payroll.generateMutation.isPending ? "Generating..." : `Generate ${payroll.previewRows.length} Records`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PayrollPreviewLoans({ r }: { r: FactoryPayrollState["previewRows"][number] }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const formatUsd = useDisplayUsdFormatter();
  if (!(r.outstandingLoans?.length ?? 0)) return null;
  return (
    <div className="border-t bg-blue-50/40 dark:bg-blue-950/20 px-3 py-2 space-y-1">
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">
          {t("factory.payrollPreviewDialog.outstandingLoan")}
          {(r.outstandingLoans?.length ?? 0) !== 1 ? "s" : ""}{" "}
          {t("factory.payrollPreviewDialog.manualRepaymentNotDeductedFromSalary")}
        </span>
        <span className="text-sm font-mono font-medium text-blue-700 dark:text-blue-400">
          {formatUsd(r.totalLoanBalance ?? 0, 2)}
        </span>
      </div>
      <div className="space-y-0.5">
        {r.outstandingLoans?.map((loan) => (
          <div key={loan.id} className="flex flex-wrap gap-2 text-xs text-muted-foreground">
            <span className="font-mono">{loan.advanceDate}</span>
            <span>
              {t("factory.payrollPreviewDialog.remaining")}{" "}
              <span className="font-mono font-medium">{formatUsd(parseFloat(loan.remainingBalance), 2)}</span>
            </span>
            {loan.notes && <span className="italic truncate max-w-[200px]">{loan.notes}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function calculateProratedTransport(hasAtt: boolean, r: PreviewWorkerRow, monthlyRate: number) {
  const proratedTransport =
    hasAtt && r.totalWorkingDays > 0 ? (r.presentDays / r.totalWorkingDays) * monthlyRate : monthlyRate;
  return proratedTransport;
}
