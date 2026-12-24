/** Employee tabs loaded on demand; the Employees list itself ships with the hub. */
export const employeesHubTabImports = {
  payroll: () => import("@/pages/factory/payroll-hub/FactoryEmployeePayrollTab"),
  attendance: () => import("@/pages/factory/payroll-hub/FactoryEmployeeAttendanceTab"),
  advances: () => import("@/pages/factory/payroll-hub/FactoryEmployeeAdvancesTab"),
  bonuses: () => import("@/pages/factory/payroll-hub/FactoryEmployeeBonusesTab"),
  withdrawals: () => import("@/pages/factory/payroll-hub/FactoryEmployeeWithdrawalsTab"),
};
