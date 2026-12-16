// Extracted from ./FactoryEmployees.tsx
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { useDateFormat } from "@/contexts/DateFormatContext";
import {
  projectPeopleReport,
  type PeopleExportColumn,
  type PeopleExportSpec,
} from "@/pages/factory/people/peopleExport";
import { type Employee } from "./useFactoryEmployeesState";

export function employeeDirectoryExportSpec(
  filtered: Employee[],
  formatDisplayDate: ReturnType<typeof useDateFormat>["formatDisplayDate"],
  exportProjection: ReturnType<typeof useUsdReportProjection>
): PeopleExportSpec<Employee> {
  const columns: PeopleExportColumn<Employee>[] = [
    { header: "#", type: "integer", width: 6, value: (_e, index) => index + 1 },
    { header: "Code", width: 14, value: (e) => e.code ?? "" },
    { header: "Name", width: 30, value: (e) => `${e.firstName} ${e.lastName}` },
    { header: "Department", value: (e) => e.department ?? "" },
    { header: "Phone", value: (e) => e.phone ?? "" },
    {
      header: "Join Date",
      width: 14,
      value: (e) => (e.joinDate ? formatDisplayDate(new Date(e.joinDate)) : ""),
    },
    { header: "Monthly Salary", type: "money", value: (e) => parseFloat(e.monthlySalary || "0") || 0 },
    { header: "Balance", type: "money", value: (e) => parseFloat(e.currentBalance || "0") || 0 },
    { header: "Status", width: 12, value: (e) => (e.active ? "Active" : "Inactive") },
  ];
  const salaryTotal = filtered.reduce((sum, e) => sum + (parseFloat(e.monthlySalary || "0") || 0), 0);
  const balanceTotal = filtered.reduce((sum, e) => sum + (parseFloat(e.currentBalance || "0") || 0), 0);
  return projectPeopleReport(
    {
      title: "Factory Employees",
      fileStem: "factory employees",
      columns,
      rows: filtered,
      footer: [null, "", `Total Employees: ${filtered.length}`, "", "", "", salaryTotal, balanceTotal, ""],
    },
    exportProjection
  );
}
