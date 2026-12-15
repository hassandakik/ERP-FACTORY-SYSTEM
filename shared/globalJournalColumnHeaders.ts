import { createColumnHeaderContract } from "./columnHeaderFilters";
import type { HeaderKind } from "./columnHeaderConditions";

/**
 * All Daybook (`/transaction-journal`) header rules. Amounts are posted money in
 * each row's native currency and are never filter options; Currency is its own
 * explicit column. A header sort orders by that column first and then by the
 * journal's usual company/type grouping.
 */
export const globalJournalColumnFields = [
  "company",
  "voucherNumber",
  "type",
  "date",
  "currency",
  "description",
] as const;
export type GlobalJournalColumnField = (typeof globalJournalColumnFields)[number];

export const globalJournalColumnLabels: Record<GlobalJournalColumnField, string> = {
  company: "Company",
  voucherNumber: "Voucher #",
  type: "Type",
  date: "Date",
  currency: "Currency",
  description: "Description",
};

export const globalJournalColumnKinds: Record<GlobalJournalColumnField, HeaderKind> = {
  company: "text",
  voucherNumber: "text",
  type: "text",
  date: "date",
  currency: "text",
  description: "text",
};

export const globalJournalColumnContract = createColumnHeaderContract(
  globalJournalColumnFields,
  globalJournalColumnKinds,
  true
);
