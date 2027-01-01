import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { BulkBonusDialog } from "./BulkBonusDialog";
import { BulkDepositDialog } from "./BulkDepositDialog";
import type { BulkDialogsProps } from "./BulkDialogsTypes";
import { BulkDialogsContent } from "./BulkDialogsContent";
export type { BulkDialogsProps } from "./BulkDialogsTypes";

export function BulkDialogs({
  deposit,
  withdrawal,
  bonus,
  employeeStaff,
  cashAccounts,
  bankAccounts,
  locations,
  allCompanyLocations,
}: BulkDialogsProps) {
  const { formatAmount } = useCurrencyContext();

  return (
    <>
      <BulkDepositDialog deposit={deposit} employeeStaff={employeeStaff} formatAmount={formatAmount} />

      {/* Bulk Withdrawal Dialog */}
      <BulkDialogsContent
        withdrawal={withdrawal}
        bankAccounts={bankAccounts}
        cashAccounts={cashAccounts}
        employeeStaff={employeeStaff}
        formatAmount={formatAmount}
      />

      {/* Bulk Bonus Dialog */}
      <BulkBonusDialog
        bonus={bonus}
        formatAmount={formatAmount}
        locations={locations}
        allCompanyLocations={allCompanyLocations}
        employeeStaff={employeeStaff}
      />
    </>
  );
}
