import { createColumnHeaderContract } from "./columnHeaderFilters";

export const retailStockCountHistoryFields = [
  "session",
  "status",
  "location",
  "created",
  "lines",
  "counted",
  "variance",
  "finalized",
] as const;
export type RetailStockCountHistoryField = (typeof retailStockCountHistoryFields)[number];
export const retailStockCountHistoryKinds = {
  session: "text",
  status: "text",
  location: "text",
  created: "date",
  lines: "number",
  counted: "number",
  variance: "number",
  finalized: "date",
} as const;
export const retailStockCountHistoryContract = createColumnHeaderContract(
  retailStockCountHistoryFields,
  retailStockCountHistoryKinds,
  true
);
export type RetailStockCountHistoryHeaders = Exclude<ReturnType<typeof retailStockCountHistoryContract.parse>, null>;
