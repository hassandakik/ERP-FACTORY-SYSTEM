import type { depositJournalTx } from "./unifiedRentalAccountingServiceHelpers";
import type { listRentalExpenseLinksTx } from "./rentalExpenseAttributionService";
import type { RentalContractRecord } from "./unifiedRentalAccountingServiceHelpers";
import { perspective } from "./unifiedRentalAccountingServiceHelpers";

export function checkCompanyLink(
  contract: RentalContractRecord,
  warnings: string[],
  deposits: Awaited<ReturnType<typeof depositJournalTx>>
) {
  if (contract.linked_company_id)
    warnings.push(
      "Shared/intercompany rental: this report covers only the owning company's postings. Linked-company cash/accrual entries must be reconciled separately."
    );
  if (
    perspective(contract) === "TENANT" &&
    deposits.some((row) => {
      const code = String(row.account_code ?? "").toUpperCase();
      return code === "TENANT-DEP" || code.startsWith("TENANT-DEP-");
    })
  )
    warnings.push(
      "This tenant-side lease has deposit postings to a landlord liability account; review the original guarantee accounting before relying on the balance."
    );
  if (
    perspective(contract) === "LANDLORD" &&
    deposits.some((row) => {
      const code = String(row.account_code ?? "").toUpperCase();
      return code === "SEC-DEP-PAID" || code.startsWith("SEC-DEP-PAID-");
    })
  )
    warnings.push(
      "This landlord-side lease has deposit postings to a tenant deposit-asset account; review the original guarantee accounting before relying on the balance."
    );
}

export function rejectUnpostedDeposit(
  postedWithoutVoucher: number,
  warnings: string[],
  foreignCurrencyRows: number,
  expenses: Awaited<ReturnType<typeof listRentalExpenseLinksTx>>
) {
  if (postedWithoutVoucher)
    warnings.push(
      `${postedWithoutVoucher} posted payment allocation(s) reference missing or retired vouchers; review their underlying posting.`
    );
  if (foreignCurrencyRows)
    warnings.push(
      `${foreignCurrencyRows} payment row(s) have a different currency from the contract and are excluded from native-currency rent totals.`
    );
  if (expenses.some((e) => e.source_status !== "active"))
    warnings.push(
      "Some expense attribution vouchers were retired, reversed or made optional; their amounts are not included in the current maintenance total."
    );
}

export function resolveCurrency(contract: RentalContractRecord, date: string) {
  const native = String(contract.currency ?? "USD")
    .trim()
    .toUpperCase();
  const until = contract.end_date && contract.end_date < date ? contract.end_date : date;
  return { native, until };
}
