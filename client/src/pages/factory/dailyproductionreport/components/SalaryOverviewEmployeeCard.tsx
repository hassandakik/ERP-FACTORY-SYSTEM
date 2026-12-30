// Extracted from ./SalaryOverviewSection.tsx to keep that module under the source-size cap.
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";

import { FIGURE_CELL_CLASS } from "./productionLook";
import type { DailyProductionReportState } from "../useDailyProductionReport";
import { SalaryOverviewEmployeeBreakdown, SalaryOverviewEmployeeTrigger } from "./SalaryOverviewEmployeeParts";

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
    <Collapsible className={FIGURE_CELL_CLASS} open={empPayrollOpen} onOpenChange={setEmpPayrollOpen}>
      <div data-testid="card-employee-expected-salary">
        <SalaryOverviewEmployeeTrigger
          ms={ms}
          empExpected={empExpected}
          empPayrollOpen={empPayrollOpen}
          setEmpPayrollOpen={setEmpPayrollOpen}
        />
        <CollapsibleContent>
          <SalaryOverviewEmployeeBreakdown ms={ms} />
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
