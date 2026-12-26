// Extracted from ./SalaryOverviewSection.tsx to keep that module under the source-size cap.
import { CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown } from "lucide-react";

import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import type { DailyProductionReportState } from "../useDailyProductionReport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type MonthlySalarySummary = DailyProductionReportState["monthlySalarySummary"];

/** Clickable summary header of the Employee Expected payroll card. */
export function SalaryOverviewEmployeeTrigger({
  ms,
  empExpected,
  empPayrollOpen,
  setEmpPayrollOpen,
}: {
  ms: MonthlySalarySummary;
  empExpected: number | null;
  empPayrollOpen: DailyProductionReportState["empPayrollOpen"];
  setEmpPayrollOpen: DailyProductionReportState["setEmpPayrollOpen"];
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const fmtSalary = useDisplayUsdNumberFormatter();
  return (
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
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("factory-production.employeeExpected")}
          </p>
          <ChevronDown
            className={`h-3.5 w-3.5 text-muted-foreground shrink-0 transition-transform duration-150 ${empPayrollOpen ? "rotate-180" : ""}`}
          />
        </div>
        <div className="flex items-baseline gap-3 mt-1 flex-wrap">
          {empExpected !== null ? (
            <p className="text-xl font-bold tabular-nums text-foreground" data-testid="text-employee-expected-salary">
              {fmtSalary(empExpected)}
            </p>
          ) : (
            <p className="text-xl font-bold tabular-nums text-muted-foreground">—</p>
          )}
          {ms && ms.daysInMonth > 0 && (
            <p className="text-sm font-semibold tabular-nums text-muted-foreground">
              {fmtSalary(ms.totalEmployeeMonthlySalary / ms.daysInMonth)}
              <span className="text-xs font-normal text-muted-foreground ms-1">/day</span>
            </p>
          )}
        </div>
        {ms && (
          <p className="text-xs text-muted-foreground mt-0.5">
            {fmtSalary(ms.totalEmployeeMonthlySalary)}{" "}
            <span className="text-muted-foreground">{t("factory-production.monthlyTotal")}</span>
          </p>
        )}
      </div>
    </CollapsibleTrigger>
  );
}

/** Per-employee expected and daily salary breakdown of the Employee Expected payroll card. */
export function SalaryOverviewEmployeeBreakdown({ ms }: { ms: MonthlySalarySummary }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const fmtSalary = useDisplayUsdNumberFormatter();
  return (
    <div className="border-t px-4 pb-3 pt-2 space-y-1">
      {ms?.employeeBreakdown && ms.employeeBreakdown.length > 0 ? (
        <>
          <div className="grid grid-cols-[minmax(0,1.4fr)_1fr_1fr] gap-1 text-xs font-medium text-muted-foreground mb-1.5 px-0.5">
            <span>{t("factory-production.employee")}</span>
            <span className="text-end">{t("factory-production.expected")}</span>
            <span className="text-end">{t("factory-production.daily")}</span>
          </div>
          {ms.employeeBreakdown.map((e) => {
            const daily = ms.daysInMonth > 0 ? e.monthlySalary / ms.daysInMonth : 0;
            return (
              <div key={e.id} className="grid grid-cols-[minmax(0,1.4fr)_1fr_1fr] gap-1 text-xs py-0.5">
                <span className="truncate text-foreground/90">{e.name}</span>
                <span className="text-end tabular-nums text-foreground">{fmtSalary(e.expected)}</span>
                <span className="text-end tabular-nums text-sky-600 dark:text-sky-400">{fmtSalary(daily)}</span>
              </div>
            );
          })}
          <div className="grid grid-cols-[minmax(0,1.4fr)_1fr_1fr] gap-1 text-xs pt-1.5 border-t mt-1">
            <span className="font-medium text-muted-foreground">{t("factory-production.total")}</span>
            <span className="text-end tabular-nums font-semibold text-foreground">
              {fmtSalary(ms.employeeBreakdown.reduce((sum, e) => sum + e.expected, 0))}
            </span>
            <span className="text-end tabular-nums font-semibold text-sky-600 dark:text-sky-400">
              {ms.daysInMonth > 0 ? fmtSalary(ms.totalEmployeeMonthlySalary / ms.daysInMonth) : "—"}
            </span>
          </div>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">{t("factory-production.noEmployeesFound")}</p>
      )}
    </div>
  );
}
