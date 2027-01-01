import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown } from "lucide-react";

import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { SalaryOverviewEmployeeCard } from "./SalaryOverviewEmployeeCard";
import type { DailyProductionReportState } from "../useDailyProductionReport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

export function SalaryOverviewSection({ report }: { report: DailyProductionReportState }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const fmtSalary = useDisplayUsdNumberFormatter();
  const {
    salaryKpi,
    monthlySalarySummary,
    workerPayrollOpen,
    setWorkerPayrollOpen,
    empPayrollOpen,
    setEmpPayrollOpen,
    preset,
    presets,
    from,
    to,
  } = report;
  return (
    <>
      {/* ── Salary Overview ── */}
      {(() => {
        const ms = monthlySalarySummary;
        const workerTotal = salaryKpi ? salaryKpi.totalExpected : null;
        const workerRemaining = ms && workerTotal !== null ? workerTotal - ms.totalWorkerPaid : null;
        const attSalaryTotal = salaryKpi ? salaryKpi.totalExpected - (ms?.totalWorkerTransport ?? 0) : null;
        const attTransportTotal = ms ? ms.totalWorkerTransport : null;
        // Employee expected: total prorated salary for the period
        const resolveSalaryPeriod = () => {
          const empExpected = ms ? ms.employeeBreakdown.reduce((sum, e) => sum + e.expected, 0) : null;
          const presetLabel =
            presets.find((p) => p.key === preset)?.label ??
            (from && to && from !== to ? `${from} → ${to}` : from || "");
          const dayRange = ms
            ? factoryProductionText("factory-production.day2", {
                day: String(ms.currentDay),
                days: String(ms.daysInMonth),
              })
            : "";
          return { presetLabel, dayRange, empExpected };
        };
        const { presetLabel, dayRange, empExpected } = resolveSalaryPeriod();

        const renderExpectedSalary = () =>
          workerTotal !== null && empExpected !== null ? (
            <>
              <div className="flex items-baseline gap-3 flex-wrap">
                <p className="text-xl font-bold tabular-nums text-foreground" data-testid="text-combined-total">
                  {fmtSalary(workerTotal + empExpected)}
                </p>
                {ms && ms.currentDay > 0 && ms.daysInMonth > 0 && (
                  <p className="text-sm font-semibold tabular-nums text-muted-foreground">
                    {fmtSalary(workerTotal / ms.currentDay + ms.totalEmployeeMonthlySalary / ms.daysInMonth)}
                    <span className="text-xs font-normal text-muted-foreground ms-1">/day</span>
                  </p>
                )}
              </div>
              {ms && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  {fmtSalary(ms.totalEmployeeMonthlySalary)}{" "}
                  <span className="text-muted-foreground">{t("factory-production.employeeMonthly")}</span>
                </p>
              )}
            </>
          ) : (
            <p className="text-xl font-bold tabular-nums text-muted-foreground">—</p>
          );
        const renderWorkerKpi = () =>
          salaryKpi && salaryKpi.perWorker.length > 0 ? (
            <>
              <div className="grid grid-cols-[minmax(0,1.3fr)_1fr_1fr_1fr] gap-1 text-xs font-medium text-muted-foreground mb-1.5 px-0.5">
                <span>{t("factory-production.worker")}</span>
                <span className="text-end">{t("factory-production.salary")}</span>
                <span className="text-end">Transport/d</span>
                <span className="text-end">{t("factory-production.daily")}</span>
              </div>
              {salaryKpi.perWorker.map((w) => {
                const dailyTransport = ms && ms.daysInMonth > 0 ? w.transport / ms.daysInMonth : 0;
                const daily = ms && ms.daysInMonth > 0 ? (w.baseSalary + w.transport) / ms.daysInMonth : 0;
                return (
                  <div key={w.code} className="grid grid-cols-[minmax(0,1.3fr)_1fr_1fr_1fr] gap-1 text-xs py-0.5">
                    <span className="truncate text-foreground/90">{w.name}</span>
                    <span className="text-end tabular-nums text-foreground">{fmtSalary(w.attendanceSalary)}</span>
                    <span className="text-end tabular-nums text-muted-foreground">
                      {w.transport > 0 ? fmtSalary(dailyTransport) : <span className="opacity-40">—</span>}
                    </span>
                    <span className="text-end tabular-nums text-brand-soft-foreground">{fmtSalary(daily)}</span>
                  </div>
                );
              })}
              <div className="grid grid-cols-[minmax(0,1.3fr)_1fr_1fr_1fr] gap-1 text-xs pt-1.5 border-t mt-1">
                <span className="font-medium text-muted-foreground">{t("factory-production.total")}</span>
                <span className="text-end tabular-nums font-semibold text-foreground">
                  {fmtSalary(attSalaryTotal ?? 0)}
                </span>
                <span className="text-end tabular-nums font-semibold text-foreground">
                  {ms && ms.daysInMonth > 0 ? fmtSalary((attTransportTotal ?? 0) / ms.daysInMonth) : "—"}
                </span>
                <span className="text-end tabular-nums font-semibold text-brand-soft-foreground">
                  {ms && ms.daysInMonth > 0
                    ? fmtSalary((ms.totalWorkerBaseSalary + ms.totalWorkerTransport) / ms.daysInMonth)
                    : "—"}
                </span>
              </div>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">{t("factory-production.noMonthlyWorkersFound")}</p>
          );
        return (
          <Collapsible defaultOpen className="min-w-0 space-y-2">
            <CollapsibleTrigger className="flex w-full items-center gap-2 [&[data-state=closed]>svg]:-rotate-90 text-xs font-semibold uppercase tracking-widest text-muted-foreground px-0.5">
              <ChevronDown size={16} />
              {tNode("factory-production.payrollOverview", { presetLabel, value: dayRange ? ` (${dayRange})` : "" })}
            </CollapsibleTrigger>
            <CollapsibleContent>
              {/* One responsive KPI row with four payroll cards. Calculations are unchanged. */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                {/* Combined: Worker Expected + Transport */}
                <Collapsible open={workerPayrollOpen} onOpenChange={setWorkerPayrollOpen}>
                  <Card className="h-full min-w-0" data-testid="card-worker-expected-salary">
                    <CollapsibleTrigger asChild>
                      <div
                        role="button"
                        tabIndex={0}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter" && event.key !== " ") return;
                          event.preventDefault();
                          setWorkerPayrollOpen((open) => !open);
                        }}
                        className="py-3 px-4 cursor-pointer select-none rounded-[inherit] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        data-testid="trigger-worker-payroll"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            {t("factory-production.workersTransport")}
                          </p>
                          <ChevronDown
                            className={`h-3.5 w-3.5 text-muted-foreground shrink-0 transition-transform duration-150 ${workerPayrollOpen ? "rotate-180" : ""}`}
                          />
                        </div>
                        <div className="flex items-baseline gap-3 mt-1 flex-wrap">
                          {workerTotal !== null ? (
                            <p
                              className="text-xl font-bold tabular-nums text-foreground"
                              data-testid="text-worker-expected-salary"
                            >
                              {fmtSalary(workerTotal)}
                            </p>
                          ) : (
                            <p className="text-xl font-bold tabular-nums text-muted-foreground">—</p>
                          )}
                          {workerTotal !== null && ms && ms.currentDay > 0 && (
                            <p className="text-sm font-semibold tabular-nums text-muted-foreground">
                              {fmtSalary(workerTotal / ms.currentDay)}
                              <span className="text-xs font-normal text-muted-foreground ms-1">/day</span>
                            </p>
                          )}
                        </div>
                        <SalarySection
                          attSalaryTotal={attSalaryTotal}
                          fmtSalary={fmtSalary}
                          attTransportTotal={attTransportTotal}
                        />
                      </div>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <div className="border-t px-4 pb-3 pt-2 space-y-1">{renderWorkerKpi()}</div>
                    </CollapsibleContent>
                  </Card>
                </Collapsible>

                <WorkerRemainingCard workerRemaining={workerRemaining} totalWorkerPaid={ms?.totalWorkerPaid} />

                {/* Total Payroll */}
                <Card className="h-full min-w-0" data-testid="card-total-payroll">
                  <CardContent className="py-3 px-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                      {t("factory-production.totalPayroll")}
                    </p>
                    {renderExpectedSalary()}
                  </CardContent>
                </Card>

                {/* Employee Expected — collapsible */}
                <SalaryOverviewEmployeeCard
                  ms={ms}
                  empExpected={empExpected}
                  empPayrollOpen={empPayrollOpen}
                  setEmpPayrollOpen={setEmpPayrollOpen}
                />
              </div>
            </CollapsibleContent>
          </Collapsible>
        );
      })()}
    </>
  );
}

function WorkerRemainingCard({
  workerRemaining,
  totalWorkerPaid,
}: {
  workerRemaining: number | null;
  totalWorkerPaid?: number;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const fmtSalary = useDisplayUsdNumberFormatter();
  return (
    <Card className="h-full min-w-0 border-warning-soft-border" data-testid="card-worker-remaining">
      <CardContent className="py-3 px-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
          {t("factory-production.workerRemaining")}
        </p>
        {workerRemaining !== null ? (
          <p
            className={
              workerRemaining < 0
                ? "text-xl font-bold tabular-nums text-brand-soft-foreground"
                : workerRemaining === 0
                  ? "text-xl font-bold tabular-nums text-success-soft-foreground"
                  : "text-xl font-bold tabular-nums text-warning-soft-foreground"
            }
            data-testid="text-worker-remaining"
          >
            {workerRemaining < 0
              ? t("factory-production.overpaid", { fmtSalary: String(fmtSalary(Math.abs(workerRemaining))) })
              : fmtSalary(workerRemaining)}
          </p>
        ) : (
          <p className="text-xl font-bold tabular-nums text-muted-foreground">—</p>
        )}
        {totalWorkerPaid !== undefined && (
          <p className="text-xs text-muted-foreground mt-0.5">
            {fmtSalary(totalWorkerPaid)}{" "}
            <span className="text-muted-foreground">{t("factory-production.paidThisMonth")}</span>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function SalarySection({
  attSalaryTotal,
  fmtSalary,
  attTransportTotal,
}: {
  attSalaryTotal: number | null;
  fmtSalary: ReturnType<typeof useDisplayUsdNumberFormatter>;
  attTransportTotal: number | null;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="flex gap-3 mt-0.5 flex-wrap">
      {attSalaryTotal !== null && (
        <p className="text-xs text-muted-foreground">
          {fmtSalary(attSalaryTotal)} <span className="text-muted-foreground">{t("factory-production.salary2")}</span>
        </p>
      )}
      {attTransportTotal !== null && (
        <p className="text-xs text-muted-foreground">
          {fmtSalary(attTransportTotal)}{" "}
          <span className="text-muted-foreground">{t("factory-production.transport")}</span>
        </p>
      )}
    </div>
  );
}
