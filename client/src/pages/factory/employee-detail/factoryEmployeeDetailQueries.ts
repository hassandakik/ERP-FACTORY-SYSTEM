// Query invalidation shared by the factory employee detail hooks.
import { refreshLists } from "@/lib/refreshGroups";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";

type CompanyId = number | null | undefined;

/** The employee record and the employee list. */
export function invalidateFactoryEmployee(companyId: CompanyId, employeeId: number | null) {
  refreshLists([
    companyQueryKey(API.factory.employees.path, companyId, employeeId),
    companyQueryKey(API.factory.employees.path, companyId),
  ]);
}

/** The employee record, its statement and the employee list (after a balance movement). */
export function invalidateFactoryEmployeeWithStatement(companyId: CompanyId, employeeId: number | null) {
  refreshLists([
    companyQueryKey(API.factory.employees.path, companyId, employeeId),
    companyQueryKey(API.factory.employees.path, companyId, employeeId, "statement"),
    companyQueryKey(API.factory.employees.path, companyId),
  ]);
}
