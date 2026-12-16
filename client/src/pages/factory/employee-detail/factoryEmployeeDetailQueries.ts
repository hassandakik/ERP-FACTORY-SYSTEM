// Query invalidation shared by the factory employee detail hooks.
import { queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";

type CompanyId = number | null | undefined;

/** The employee record and the employee list. */
export function invalidateFactoryEmployee(companyId: CompanyId, employeeId: number | null) {
  void queryClient.invalidateQueries({
    queryKey: companyQueryKey(API.factory.employees.path, companyId, employeeId),
  });
  void queryClient.invalidateQueries({
    queryKey: companyQueryKey(API.factory.employees.path, companyId),
  });
}

/** The employee record, its statement and the employee list (after a balance movement). */
export function invalidateFactoryEmployeeWithStatement(companyId: CompanyId, employeeId: number | null) {
  void queryClient.invalidateQueries({
    queryKey: companyQueryKey(API.factory.employees.path, companyId, employeeId),
  });
  void queryClient.invalidateQueries({
    queryKey: companyQueryKey(API.factory.employees.path, companyId, employeeId, "statement"),
  });
  void queryClient.invalidateQueries({
    queryKey: companyQueryKey(API.factory.employees.path, companyId),
  });
}
