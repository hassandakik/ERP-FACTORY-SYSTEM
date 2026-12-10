import { createColumnHeaderContract } from "./columnHeaderFilters";

export const retailSalesHistoryHeaderFields = ["receipt", "date", "customer", "status"] as const;
export type RetailSalesHistoryHeaderField = (typeof retailSalesHistoryHeaderFields)[number];
export const retailSalesHistoryHeaderKinds = {
  receipt: "number",
  date: "date",
  customer: "text",
  status: "text",
} as const;
export const retailSalesHistoryHeaderContract = createColumnHeaderContract(
  retailSalesHistoryHeaderFields,
  retailSalesHistoryHeaderKinds,
  true
);
export type RetailSalesHistoryHeaders = Exclude<ReturnType<typeof retailSalesHistoryHeaderContract.parse>, null>;
