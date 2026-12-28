/** The Employees cards: how many there are by status, which also filter the list, and the monthly payroll. */
import { DollarSign, UserCheck2, UserMinus, Users } from "lucide-react";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { PeopleKpiCards } from "@/pages/factory/people/PeopleRoster";
import { peopleStatusCard, type PeopleStatusFilter } from "@/pages/factory/people/PeopleRosterParts";
import type { Employee } from "./useFactoryEmployeesState";

export function FactoryEmployeesSummary({
  employees,
  isLoading,
  statusFilter,
  onStatusChange,
}: {
  employees: Employee[];
  isLoading: boolean;
  statusFilter: string;
  onStatusChange: (status: PeopleStatusFilter) => void;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const fmt = useDisplayUsdFormatter();
  const active = employees.filter((employee) => employee.active);
  const monthlyPayroll = active.reduce((sum, employee) => sum + parseFloat(employee.monthlySalary || "0"), 0);
  const statusCard = (status: PeopleStatusFilter, count: number) => ({
    value: String(count),
    ...peopleStatusCard(status, statusFilter, onStatusChange),
  });
  return (
    <PeopleKpiCards
      loading={isLoading}
      data-testid="employees-summary"
      cards={[
        { label: t("factory-staff.total"), icon: Users, ...statusCard("All", employees.length) },
        { label: t("factory-staff.active"), icon: UserCheck2, ...statusCard("Active", active.length) },
        {
          label: t("factory-staff.inactive"),
          icon: UserMinus,
          ...statusCard("Inactive", employees.length - active.length),
        },
        { label: t("factory-staff.monthlyPayroll"), value: fmt(monthlyPayroll), icon: DollarSign, emphasis: true },
      ]}
    />
  );
}
