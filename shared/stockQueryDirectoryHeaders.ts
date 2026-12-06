import { createColumnHeaderContract } from "./columnHeaderFilters";

export const stockQueryDirectoryFields = ["code", "name", "status"] as const;
export type StockQueryDirectoryField = (typeof stockQueryDirectoryFields)[number];
export const stockQueryDirectoryKinds = { code: "text", name: "text", status: "text" } as const;
export const stockQueryDirectoryContract = createColumnHeaderContract(
  stockQueryDirectoryFields,
  stockQueryDirectoryKinds
);
