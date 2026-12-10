import { createColumnHeaderContract } from "./columnHeaderFilters";
import type { HeaderKind } from "./columnHeaderConditions";

export const daybookColumnFields = ["date", "type", "description", "amount"] as const;
export type DaybookColumnField = (typeof daybookColumnFields)[number];

export const daybookColumnLabels: Record<DaybookColumnField, string> = {
  date: "Date",
  type: "Type",
  description: "Description",
  amount: "Posted Row Amount",
};

export const daybookColumnKinds: Record<DaybookColumnField, HeaderKind> = {
  date: "date",
  type: "text",
  description: "text",
  amount: "number",
};

export const daybookColumnContract = createColumnHeaderContract(daybookColumnFields, daybookColumnKinds, true);
