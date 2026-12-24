import { importWithOpenTab } from "@/lib/openTabImport";
import { employeesHubTabImports } from "./employeesHubTabImports";

/** Payroll & Benefits sections loaded on demand; the Workers section ships with the hub. */
export const payrollHubSectionImports = {
  employees: importWithOpenTab(() => import("@/pages/factory/payroll-hub/FactoryEmployeesHub"), {
    keys: ["tab"],
    imports: employeesHubTabImports,
  }),
  insurance: () => import("@/pages/factory/payroll-hub/FactoryInsurance"),
};
