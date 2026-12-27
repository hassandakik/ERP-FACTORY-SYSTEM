import { formatUsdOrZero } from "@/lib/moneyDisplay";
/**
 * PayrollDetailDialog — extracted from FactoryWorkerDetail.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import { interfaceLocale } from "@/lib/format/formatSettings";
import { statusLabel } from "../../factoryattendance/machine/machineAttendanceLabels";
import type { DataTableColumn } from "@/components/ui/data-table";
import type { useFactoryWorkerDetailModel } from "../../factoryworkerdetail/useFactoryWorkerDetailModel";

type FactoryWorkerDetailModel = ReturnType<typeof useFactoryWorkerDetailModel>;
import { DollarSign } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, FactoryStaffMessage } from "@/i18n/catalog/factory-staff";

type PayrollDetailRow = {
  att: { id: number; attendanceDate: string; status: string; shift: string | null; notes: string | null };
  dayName: string;
  statusColors: Record<string, string>;
};

const PAYROLL_DETAIL_DIALOG_COLUMNS: DataTableColumn<PayrollDetailRow>[] = [
  {
    id: "date",
    header: <FactoryStaffMessage k="factory-staff.date2" />,
    className: "text-sm font-mono",
    cell: ({ att }) => att.attendanceDate,
  },
  {
    id: "day",
    header: <FactoryStaffMessage k="factory-staff.day" />,
    className: "text-sm text-muted-foreground",
    cell: ({ dayName }) => dayName,
  },
  {
    id: "status",
    header: <FactoryStaffMessage k="factory-staff.status" />,
    cell: ({ att, statusColors }) => (
      <span className={`text-sm font-medium ${statusColors[att.status] || ""}`}>{statusLabel(att.status)}</span>
    ),
  },
  {
    id: "shift",
    header: <FactoryStaffMessage k="factory-staff.shift" />,
    className: "text-sm text-muted-foreground",
    cell: ({ att }) => att.shift || "—",
  },
  {
    id: "notes",
    header: <FactoryStaffMessage k="factory-staff.notes" />,
    className: "text-sm text-muted-foreground",
    cell: ({ att }) => att.notes || "—",
  },
];

export function PayrollDetailDialog({
  detailPayrollId,
  payrollDetail,
  payrollDetailLoading,
  setDetailPayrollId,
}: {
  detailPayrollId: FactoryWorkerDetailModel["detailPayrollId"];
  payrollDetail: FactoryWorkerDetailModel["payrollDetail"];
  payrollDetailLoading: FactoryWorkerDetailModel["payrollDetailLoading"];
  setDetailPayrollId: FactoryWorkerDetailModel["setDetailPayrollId"];
}) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Dialog
      open={detailPayrollId !== null}
      onOpenChange={(open) => {
        if (!open) setDetailPayrollId(null);
      }}
    >
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <DollarSign className="h-4 w-4" />
            {t("factory-staff.payrollDetail")}
            {payrollDetail && (
              <span className="text-sm font-normal text-muted-foreground ms-1">
                {payrollDetail.payroll.periodStart?.slice(0, 10)} – {payrollDetail.payroll.periodEnd?.slice(0, 10)}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        {payrollDetailLoading ? (
          <div className="space-y-2 py-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : payrollDetail ? (
          <div className="space-y-5">
            {/* Pay Breakdown */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                {t("factory-staff.payBreakdown")}
              </p>
              <div className="rounded-md border divide-y text-sm">
                {[
                  { label: t("factory-staff.baseSalary"), value: payrollDetail.payroll.baseSalary, className: "" },
                  {
                    label: t("factory-staff.transportAllowance"),
                    value: payrollDetail.payroll.transport || "0",
                    className: "",
                  },
                  {
                    label: t("factory-staff.bonuses"),
                    value: payrollDetail.payroll.bonuses,
                    className: "text-success-soft-foreground",
                  },
                  {
                    label: t("factory-staff.overtimePay"),
                    value: payrollDetail.payroll.overtimePay || "0",
                    className: "",
                  },
                  {
                    label: t("factory-staff.advancesDeducted"),
                    value: payrollDetail.payroll.advances,
                    className: "text-destructive-soft-foreground",
                  },
                  {
                    label: t("factory-staff.otherDeductions2"),
                    value: payrollDetail.payroll.deductions || "0",
                    className: "text-destructive-soft-foreground",
                  },
                ].map(({ label, value, className }) => (
                  <div key={label} className="flex justify-between items-center px-3 py-2">
                    <span className="text-muted-foreground">{label}</span>
                    <span className={`font-mono font-medium ${className}`}>{formatUsdOrZero(value)}</span>
                  </div>
                ))}
                <div className="flex justify-between items-center px-3 py-2.5 bg-muted/40 font-semibold">
                  <span>{t("factory-staff.netSalary")}</span>
                  <span className="font-mono text-base">{formatUsdOrZero(payrollDetail.payroll.netSalary)}</span>
                </div>
              </div>
            </div>

            {/* Attendance Summary */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                {t("factory-staff.attendanceSummary")}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    label: t("factory-staff.presentDays"),
                    value: parseFloat(payrollDetail.payroll.presentDays || "0"),
                    color: "text-success-soft-foreground",
                  },
                  {
                    label: t("factory-staff.absentDays"),
                    value: parseFloat(payrollDetail.payroll.absentDays || "0"),
                    color: "text-destructive-soft-foreground",
                  },
                  {
                    label: t("factory-staff.workingDays"),
                    value: payrollDetail.payroll.totalWorkingDays || 0,
                    color: "",
                  },
                ].map(({ label, value, color }) => (
                  <Card key={label}>
                    <CardContent className="p-3 text-center">
                      <p className={`text-xl font-bold ${color}`}>{value}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>

            {/* Per-day Attendance */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                {t("factory-staff.dailyAttendance")}
                {payrollDetail.attendance.length > 0 && (
                  <span className="ms-2 normal-case font-normal">
                    {tNode("factory-staff.records", { count: payrollDetail.attendance.length })}
                  </span>
                )}
              </p>
              {payrollDetail.attendance.length === 0 ? (
                <div className="rounded-md border px-4 py-6 text-center text-sm text-muted-foreground">
                  {t("factory-staff.noAttendanceRecordsFor")}
                </div>
              ) : (
                <DataTable
                  columns={PAYROLL_DETAIL_DIALOG_COLUMNS}
                  rows={payrollDetail.attendance.map((att) => {
                    const d = new Date(att.attendanceDate + "T00:00:00");
                    const dayName = d.toLocaleDateString(interfaceLocale(), { weekday: "short" });
                    const statusColors: Record<string, string> = {
                      Present: "text-success-soft-foreground",
                      Late: "text-warning-soft-foreground",
                      "Half Day": "text-blue-700 dark:text-blue-400",
                      Absent: "text-destructive-soft-foreground",
                    };
                    return { att, dayName, statusColors };
                  })}
                  rowKey={({ att }) => att.id}
                  rowProps={({ att }) => ({ "data-testid": `row-detail-att-${att.id}` })}
                />
              )}
            </div>

            {/* Extra stats (bales / kg / overtime) */}
            <ProductionStats payroll={payrollDetail.payroll} />

            {/* Notes */}
            {payrollDetail.payroll.notes && (
              <div className="rounded-md bg-muted/40 px-3 py-2 text-sm">
                <span className="text-muted-foreground text-xs font-medium">{t("factory-staff.notes2")} </span>
                {payrollDetail.payroll.notes}
              </div>
            )}
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => setDetailPayrollId(null)} data-testid="button-close-payroll-detail">
            {t("factory-staff.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Payroll = NonNullable<FactoryWorkerDetailModel["payrollDetail"]>["payroll"];

function ProductionStats({ payroll }: { payroll: Payroll }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const bales = Number(payroll.balesCount ?? 0);
  const kg = Number(payroll.kgProcessed ?? 0);
  const overtime = Number(payroll.overtimeHours ?? 0);
  if (!(bales > 0 || kg > 0 || overtime > 0)) return null;
  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
        {t("factory-staff.production")}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {bales > 0 && (
          <Card>
            <CardContent className="p-3 text-center">
              <p className="text-xl font-bold">{payroll.balesCount}</p>
              <p className="text-xs text-muted-foreground">{t("factory-staff.bales")}</p>
            </CardContent>
          </Card>
        )}
        {kg > 0 && (
          <Card>
            <CardContent className="p-3 text-center">
              <p className="text-xl font-bold">{kg.toFixed(1)}</p>
              <p className="text-xs text-muted-foreground">KG</p>
            </CardContent>
          </Card>
        )}
        {overtime > 0 && (
          <Card>
            <CardContent className="p-3 text-center">
              <p className="text-xl font-bold">{overtime.toFixed(1)}</p>
              <p className="text-xs text-muted-foreground">{t("factory-staff.otHours")}</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
