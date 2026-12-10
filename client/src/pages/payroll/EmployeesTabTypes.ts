import type { Employee } from "@shared/schema";
import type { EmployeeGroup } from "./payrollTypes";
import type { PayrollEmployee } from "./payrollContracts";
import type { EmployeeListFilter } from "./useEmployeeListFilter";

/** What the Employees tab can start; each action belongs to one payroll feature hook. */
export interface EmployeeActions {
  openCreateEmployee: () => void;
  openCreateGroup: () => void;
  openGroupMembers: (group: EmployeeGroup) => void;
  openBulkDeposit: () => void;
  openBulkBonus: () => void;
  openBulkWithdrawal: () => void;
  openStatement: (employee: PayrollEmployee) => void;
  openDeposit: (employee: Employee) => void;
  openBonus: (employee: Employee) => void;
  openWithdrawal: (employee: Employee) => void;
  openEditEmployee: (employee: Employee) => void;
  deleteEmployee: (employee: Employee) => void;
}

export interface EmployeesTabProps {
  employeeStaff: PayrollEmployee[];
  filter: EmployeeListFilter;
  employeeGroups: EmployeeGroup[];
  /** Bonuses saved from the bonus dialog and not yet deposited. */
  pendingBonusCount: number;
  actions: EmployeeActions;
  /** False for View Only and Create Only: hide controls that change existing records. */
  canChangeExistingRecords: boolean;
  canCreate: (method: string, path: string) => boolean;
}
