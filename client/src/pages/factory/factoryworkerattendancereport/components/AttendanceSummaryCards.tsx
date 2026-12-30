/**
 * AttendanceSummaryCards — extracted presentational sub-component.
 *
 * Extracted from FactoryWorkerAttendanceReport.tsx during the god-file split.
 */
import { Card, CardContent } from "@/components/ui/card";
import { CalendarCheck2, Coins, HandCoins, UsersRound, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkerReportRow } from "../types";
import { fmtCurrency } from "../utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, FactoryStaffMessage } from "@/i18n/catalog/factory-staff";

export type AttendanceSalaryKpi = {
  totalExpected: number;
  totalPaid: number;
  totalRemaining: number;
};
export function AttendanceSummaryCards({
  filteredWorkers,
  overallPct,
  salaryKpi,
}: {
  filteredWorkers: WorkerReportRow[];
  overallPct: number | null;
  salaryKpi: AttendanceSalaryKpi | null;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 print:grid-cols-5">
      <Card className="relative min-w-0 overflow-hidden rounded-2xl border shadow-sm dark:shadow-[0_12px_25px_rgba(0,0,0,0.22)] print:rounded-none print:border-border print:bg-white print:bg-none print:shadow-none border-blue-300/70 dark:border-blue-500/60 bg-blue-50 dark:bg-[hsl(var(--factory-hue)_59%_25%)]  ">
        <CardContent className="flex min-h-[106px] items-center gap-3 p-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl print:hidden bg-blue-100 text-blue-600 dark:bg-blue-500/25 dark:text-blue-300">
            <UsersRound className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-xs font-medium text-muted-foreground">{t("factory-staff.workers")}</p>
            <p className="text-2xl font-bold tabular-nums tracking-tight" data-testid="stat-total-workers">
              {filteredWorkers.length}
            </p>
            {filteredWorkers.some((worker) => worker.active === false) && (
              <p className="mt-1 text-[10px] text-muted-foreground" data-testid="stat-worker-status-breakdown">
                {filteredWorkers.filter((worker) => worker.active !== false).length} {t("factory-staff.active2")}{" "}
                {filteredWorkers.filter((worker) => worker.active === false).length} {t("factory-staff.inactive2")}
              </p>
            )}
          </div>
        </CardContent>
      </Card>
      <Card className="relative min-w-0 overflow-hidden rounded-2xl border shadow-sm dark:shadow-[0_12px_25px_rgba(0,0,0,0.22)] print:rounded-none print:border-border print:bg-white print:bg-none print:shadow-none border-success-soft-border bg-success-soft dark:bg-card  ">
        <CardContent className="flex min-h-[106px] items-center gap-3 p-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl print:hidden bg-success-soft text-success-soft-foreground">
            <CalendarCheck2 className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-xs font-medium text-muted-foreground">{t("factory-staff.attendanceRate")}</p>
            <p
              className={cn(
                "text-2xl font-bold tabular-nums tracking-tight",
                overallPct === null
                  ? "text-muted-foreground"
                  : overallPct >= 90
                    ? "text-success-soft-foreground"
                    : overallPct >= 75
                      ? "text-warning-soft-foreground"
                      : "text-destructive-soft-foreground"
              )}
              data-testid="stat-attendance-pct"
            >
              {overallPct !== null ? `${overallPct}%` : "—"}
            </p>
          </div>
        </CardContent>
      </Card>
      <Card className="relative min-w-0 overflow-hidden rounded-2xl border shadow-sm dark:shadow-[0_12px_25px_rgba(0,0,0,0.22)] print:rounded-none print:border-border print:bg-white print:bg-none print:shadow-none border-violet-300/70 dark:border-violet-500/60 bg-blue-50 dark:bg-[hsl(var(--factory-hue)_34%_28%)]  ">
        <CardContent className="flex min-h-[106px] items-center gap-3 p-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl print:hidden bg-violet-100 text-violet-700 dark:bg-violet-500/25 dark:text-violet-300">
            <Coins className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-xs font-medium text-muted-foreground">{t("factory-staff.expectedSalary")}</p>
            <ExpectedSalaryNote salaryKpi={salaryKpi} />
          </div>
        </CardContent>
      </Card>
      <Card className="relative min-w-0 overflow-hidden rounded-2xl border shadow-sm dark:shadow-[0_12px_25px_rgba(0,0,0,0.22)] print:rounded-none print:border-border print:bg-white print:bg-none print:shadow-none border-cyan-300/70 dark:border-cyan-500/60 bg-blue-50 dark:bg-[hsl(var(--factory-hue)_70%_19%)]  ">
        <CardContent className="flex min-h-[106px] items-center gap-3 p-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl print:hidden bg-cyan-100 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300">
            <HandCoins className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-xs font-medium text-muted-foreground">{t("factory-staff.paidSalary")}</p>
            <p
              className="break-words text-xl font-bold tabular-nums tracking-tight text-success-soft-foreground"
              data-testid="stat-paid-salary"
            >
              {salaryKpi ? fmtCurrency(salaryKpi.totalPaid) : "—"}
            </p>
          </div>
        </CardContent>
      </Card>
      <Card className="relative min-w-0 overflow-hidden rounded-2xl border shadow-sm dark:shadow-[0_12px_25px_rgba(0,0,0,0.22)] print:rounded-none print:border-border print:bg-white print:bg-none print:shadow-none border-warning-soft-border bg-warning-soft dark:bg-card  ">
        <CardContent className="flex min-h-[106px] items-center gap-3 p-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl print:hidden bg-warning-soft text-warning-soft-foreground">
            <Wallet className="h-6 w-6" />
          </div>
          {renderRemainingSalary(salaryKpi)}
        </CardContent>
      </Card>
    </div>
  );
}

function ExpectedSalaryNote({ salaryKpi }: { salaryKpi: AttendanceSalaryKpi | null }) {
  return (
    <p
      className="break-words text-xl font-bold tabular-nums tracking-tight text-foreground"
      data-testid="stat-expected-salary"
    >
      {salaryKpi ? fmtCurrency(salaryKpi.totalExpected) : "—"}
    </p>
  );
}

function renderRemainingSalary(salaryKpi: AttendanceSalaryKpi | null) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-medium text-muted-foreground">
        <FactoryStaffMessage k="factory-staff.remainingSalary" />
      </p>
      <p
        className={cn(
          "break-words text-xl font-bold tabular-nums tracking-tight",
          !salaryKpi
            ? "text-muted-foreground"
            : salaryKpi.totalRemaining < 0
              ? "text-blue-600 dark:text-blue-400"
              : salaryKpi.totalRemaining === 0
                ? "text-success-soft-foreground"
                : "text-warning-soft-foreground"
        )}
        data-testid="stat-remaining-salary"
      >
        {salaryKpi ? (
          salaryKpi.totalRemaining < 0 ? (
            <FactoryStaffMessage
              k="factory-staff.overpaid"
              params={{ fmtCurrency: String(fmtCurrency(Math.abs(salaryKpi.totalRemaining))) }}
            />
          ) : (
            fmtCurrency(salaryKpi.totalRemaining)
          )
        ) : (
          "—"
        )}
      </p>
      {salaryKpi && salaryKpi.totalRemaining < 0 && (
        <p className="text-[11px] text-blue-500 dark:text-blue-400 mt-0.5">
          <FactoryStaffMessage k="factory-staff.overpaid2" />
        </p>
      )}
    </div>
  );
}
