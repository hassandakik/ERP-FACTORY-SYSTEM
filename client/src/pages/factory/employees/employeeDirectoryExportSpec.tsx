// Extracted from ./FactoryEmployees.tsx
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { useDateFormat } from "@/contexts/DateFormatContext";
import {
  projectPeopleReport,
  type PeopleExportColumn,
  type PeopleExportSpec,
} from "@/pages/factory/people/peopleExport";
import { type Employee } from "./useFactoryEmployeesState";
import { factoryStaffText } from "@/i18n/catalog/factory-staff";

export function employeeDirectoryExportSpec(
  filtered: Employee[],
  formatDisplayDate: ReturnType<typeof useDateFormat>["formatDisplayDate"],
  exportProjection: ReturnType<typeof useUsdReportProjection>
): PeopleExportSpec<Employee> {
  const columns: PeopleExportColumn<Employee>[] = [
    { header: "#", type: "integer", width: 6, value: (_e, index) => index + 1 },
    { header: factoryStaffText("factory-staff.code"), width: 14, value: (e) => e.code ?? "" },
    { header: factoryStaffText("factory-staff.name"), width: 30, value: (e) => `${e.firstName} ${e.lastName}` },
    { header: factoryStaffText("factory-staff.department"), value: (e) => e.department ?? "" },
    { header: factoryStaffText("factory-staff.phone"), value: (e) => e.phone ?? "" },
    {
      header: factoryStaffText("factory-staff.joinDate"),
      width: 14,
      value: (e) => (e.joinDate ? formatDisplayDate(new Date(e.joinDate)) : ""),
    },
    {
      header: factoryStaffText("factory-staff.monthlySalary"),
      type: "money",
      value: (e) => parseFloat(e.monthlySalary || "0") || 0,
    },
    {
      header: factoryStaffText("factory-staff.balance"),
      type: "money",
      value: (e) => parseFloat(e.currentBalance || "0") || 0,
    },
    {
      header: factoryStaffText("factory-staff.status"),
      width: 12,
      value: (e) => (e.active ? factoryStaffText("factory-staff.active") : factoryStaffText("factory-staff.inactive")),
    },
  ];
  const salaryTotal = filtered.reduce((sum, e) => sum + (parseFloat(e.monthlySalary || "0") || 0), 0);
  const balanceTotal = filtered.reduce((sum, e) => sum + (parseFloat(e.currentBalance || "0") || 0), 0);
  return projectPeopleReport(
    {
      title: factoryStaffText("factory-staff.factoryEmployees"),
      fileStem: "factory employees",
      columns,
      rows: filtered,
      footer: [
        null,
        "",
        factoryStaffText("factory-staff.totalEmployees2", { count: String(filtered.length) }),
        "",
        "",
        "",
        salaryTotal,
        balanceTotal,
        "",
      ],
    },
    exportProjection
  );
}
