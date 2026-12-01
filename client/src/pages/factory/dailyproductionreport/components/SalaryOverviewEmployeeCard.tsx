// Extracted from ./SalaryOverviewSection.tsx to keep that module under the source-size cap.
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown } from "lucide-react";

import { fmtSalary } from "../utils";
import type { DailyProductionReportState } from "../useDailyProductionReport";

/** Employee Expected — collapsible payroll card of the Salary Overview row. */
export function SalaryOverviewEmployeeCard({
  ms,
  empExpected,
  empPayrollOpen,
  setEmpPayrollOpen,
}: {
  ms: DailyProductionReportState["monthlySalarySummary"];
  empExpected: number | null;
  empPayrollOpen: DailyProductionReportState["empPayrollOpen"];
  setEmpPayrollOpen: DailyProductionReportState["setEmpPayrollOpen"];
}) {
  return (
    <Collapsible open={empPayrollOpen} onOpenChange={setEmpPayrollOpen}>
      <Card data-testid="card-employee-expected-salary">
        <CollapsibleTrigger asChild>
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              setEmpPayrollOpen((open) => !open);
            }}
            className="py-3 px-4 cursor-pointer select-none rounded-[inherit] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            data-testid="trigger-employee-payroll"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Employee Expected</p>
              <ChevronDown
                className={`h-3.5 w-3.5 text-muted-foreground shrink-0 transition-transform duration-150 ${empPayrollOpen ? "rotate-180" : ""}`}
              />
            </div>
            <div className="flex items-baseline gap-3 mt-1 flex-wrap">
              {empExpected !== null ? (
                <p
                  className="text-xl font-bold tabular-nums text-foreground"
                  data-testid="text-employee-expected-salary"
                >
                  {fmtSalary(empExpected)}
                </p>
              ) : (
                <p className="text-xl font-bold tabular-nums text-muted-foreground">—</p>
              )}
              {ms && ms.daysInMonth > 0 && (
                <p className="text-sm font-semibold tabular-nums text-muted-foreground">
                  {fmtSalary(ms.totalEmployeeMonthlySalary / ms.daysInMonth)}
                  <span className="text-xs font-normal opacity-60 ml-1">/day</span>
                </p>
              )}
            </div>
            {ms && (
              <p className="text-xs text-muted-foreground mt-0.5">
                {fmtSalary(ms.totalEmployeeMonthlySalary)} <span className="opacity-60">monthly total</span>
              </p>
            )}
          </div>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="border-t px-4 pb-3 pt-2 space-y-1">
            {ms?.employeeBreakdown && ms.employeeBreakdown.length > 0 ? (
              <>
                <div className="grid grid-cols-3 gap-1 text-xs font-medium text-muted-foreground mb-1.5 px-0.5">
                  <span>Employee</span>
                  <span className="text-right">Expected</span>
                  <span className="text-right">Daily</span>
                </div>
                {ms.employeeBreakdown.map((e) => {
                  const daily = ms.daysInMonth > 0 ? e.monthlySalary / ms.daysInMonth : 0;
                  return (
                    <div key={e.id} className="grid grid-cols-3 gap-1 text-xs py-0.5">
                      <span className="truncate text-foreground/90">{e.name}</span>
                      <span className="text-right tabular-nums text-foreground">{fmtSalary(e.expected)}</span>
                      <span className="text-right tabular-nums text-sky-600 dark:text-sky-400">{fmtSalary(daily)}</span>
                    </div>
                  );
                })}
                <div className="grid grid-cols-3 gap-1 text-xs pt-1.5 border-t mt-1">
                  <span className="font-medium text-muted-foreground">Total</span>
                  <span className="text-right tabular-nums font-semibold text-foreground">
                    {fmtSalary(ms.employeeBreakdown.reduce((sum, e) => sum + e.expected, 0))}
                  </span>
                  <span className="text-right tabular-nums font-semibold text-sky-600 dark:text-sky-400">
                    {ms.daysInMonth > 0 ? fmtSalary(ms.totalEmployeeMonthlySalary / ms.daysInMonth) : "—"}
                  </span>
                </div>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">No employees found.</p>
            )}
          </div>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
