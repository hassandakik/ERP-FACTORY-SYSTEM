import type { CombinedAccount } from "@/components/AccountAutocomplete";
import type { useJournalFormSetup } from "./useJournalFormSetup";

type AccountLists = Pick<
  ReturnType<typeof useJournalFormSetup>,
  | "ledgerAccounts"
  | "bankAccounts"
  | "suppliers"
  | "supplierSearchResults"
  | "employees"
  | "fixedAssets"
  | "customers"
  | "customerSearchResults"
  | "factorySuppliersList"
>;

/** The loaded rows, then those only the server search found. */
function withSearchResults<T extends { id: number }>(loaded: T[], found: T[]): T[] {
  return [...loaded, ...found.filter((row) => !loaded.some((existing) => existing.id === row.id))];
}

/** Every account a journal line can use, by name. */
export function journalAccountOptions(lists: AccountLists): CombinedAccount[] {
  const accounts: CombinedAccount[] = [
    ...lists.ledgerAccounts.map(({ id, name, code }) => ({ type: "ledger" as const, id, name, code })),
    ...lists.bankAccounts.map((row) => ({
      type: "bank" as const,
      id: row.id,
      name: row.bankName,
      code: row.accountNumber,
    })),
    ...withSearchResults(lists.suppliers, lists.supplierSearchResults).map((row) => ({
      type: "supplier" as const,
      id: row.id,
      name: row.legalName,
      code: row.code,
    })),
    ...lists.employees.map((row) => ({
      type: "employee" as const,
      id: row.id,
      name: `${row.firstName} ${row.lastName}`,
      code: row.code,
      openingBalance: row.openingBalance,
    })),
    ...lists.fixedAssets.map(({ id, name, code, openingBalance }) => ({
      type: "fixedAsset" as const,
      id,
      name,
      code,
      openingBalance,
    })),
    ...withSearchResults(lists.customers, lists.customerSearchResults).map((row) => ({
      type: "customer" as const,
      id: row.id,
      name: row.legalName,
      code: row.code,
      openingBalance: row.openingBalance,
    })),
    ...lists.factorySuppliersList.map(({ id, name }) => ({
      type: "factorySupplier" as const,
      id,
      name,
      code: String(id),
    })),
  ];
  return accounts.sort((left, right) => (left.name || "").localeCompare(right.name || ""));
}
