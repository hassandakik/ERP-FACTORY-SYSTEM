import type { PayrollCompanyLocation, PayrollEmployee, PayrollLocation } from "./payrollContracts";
import type { AccountOption } from "./payrollTypes";
import type { BulkBonusController } from "./useBulkBonus";
import type { BulkSalaryDepositController } from "./useBulkSalaryDeposit";
import type { BulkWithdrawalController } from "./useBulkWithdrawal";

/** The three bulk employee dialogs, each driven by its own feature hook. */
export interface BulkDialogsProps {
  deposit: BulkSalaryDepositController;
  withdrawal: BulkWithdrawalController;
  bonus: BulkBonusController;
  employeeStaff: PayrollEmployee[];
  cashAccounts: AccountOption[];
  bankAccounts: AccountOption[];
  locations: PayrollLocation[];
  allCompanyLocations: PayrollCompanyLocation[];
}
