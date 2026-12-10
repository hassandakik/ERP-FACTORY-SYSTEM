import type { ReactNode } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import ERPRunPayroll from "@/components/ERPRunPayroll";
import { isPayrollSection, type PayrollSection } from "./payrollTabs";

export function PayrollTabs({
  selectedTab,
  setSelectedTab,
  employeesTab,
  workersTab,
  advancesTab,
}: {
  selectedTab: PayrollSection;
  setSelectedTab: (nextValue: PayrollSection) => void;
  employeesTab: ReactNode;
  workersTab: ReactNode;
  advancesTab: ReactNode;
}) {
  return (
    <Tabs value={selectedTab} onValueChange={(value) => isPayrollSection(value) && setSelectedTab(value)}>
      {/* Phones scroll the tab row instead of squeezing four labels into equal columns. */}
      <div className="erp-mobile-scroll-tabs pb-1">
        <TabsList className="w-max min-w-full sm:min-w-0 sm:w-fit" aria-label="Payroll sections">
          <TabsTrigger value="employees">Employees</TabsTrigger>
          <TabsTrigger value="workers">Workers</TabsTrigger>
          <TabsTrigger value="advances">Advances + Deductions</TabsTrigger>
          <TabsTrigger value="run-payroll">Run Payroll</TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="employees">{employeesTab}</TabsContent>

      <TabsContent value="workers">{workersTab}</TabsContent>

      <TabsContent value="advances">{advancesTab}</TabsContent>

      <TabsContent value="run-payroll">
        <ERPRunPayroll />
      </TabsContent>
    </Tabs>
  );
}
