import type { ReactNode } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import ERPRunPayroll from "@/components/ERPRunPayroll";
import { isPayrollSection, type PayrollSection } from "./payrollTabs";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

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
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <Tabs value={selectedTab} onValueChange={(value) => isPayrollSection(value) && setSelectedTab(value)}>
      {/* Phones scroll the tab row instead of squeezing four labels into equal columns. */}
      <TabsList aria-label={t("payroll.payrollSections")}>
        <TabsTrigger value="employees">{t("payroll.employeesText")}</TabsTrigger>
        <TabsTrigger value="workers">{t("payroll.workers")}</TabsTrigger>
        <TabsTrigger value="advances">{t("payroll.advancesDeductions")}</TabsTrigger>
        <TabsTrigger value="run-payroll">{t("payroll.runPayroll")}</TabsTrigger>
      </TabsList>

      <TabsContent value="employees">{employeesTab}</TabsContent>

      <TabsContent value="workers">{workersTab}</TabsContent>

      <TabsContent value="advances">{advancesTab}</TabsContent>

      <TabsContent value="run-payroll">
        <ERPRunPayroll />
      </TabsContent>
    </Tabs>
  );
}
