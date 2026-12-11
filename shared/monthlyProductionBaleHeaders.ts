import { createColumnHeaderContract, type ColumnHeaderFilters } from "./columnHeaderFilters";
import type { HeaderKind } from "./columnHeaderConditions";

export type MonthlyBaleView = "condensed" | "detailed";
export const monthlyBaleHeaderKinds = {
  date: "date",
  product: "text",
  quantity: "number",
  weight: "number",
  reference: "text",
  code: "text",
  categoryGrade: "text",
  location: "text",
  status: "text",
} as const satisfies Record<string, HeaderKind>;
export type MonthlyBaleField = keyof typeof monthlyBaleHeaderKinds;
export type MonthlyBaleHeaders = ColumnHeaderFilters<MonthlyBaleField>;

export const monthlyBaleFields = (view: MonthlyBaleView): readonly MonthlyBaleField[] =>
  view === "condensed"
    ? ["date", "product", "quantity", "weight"]
    : ["reference", "code", "date", "product", "weight", "quantity", "categoryGrade", "location", "status"];

const condensed = createColumnHeaderContract<MonthlyBaleField>(monthlyBaleFields("condensed"), monthlyBaleHeaderKinds);
const detailed = createColumnHeaderContract<MonthlyBaleField>(monthlyBaleFields("detailed"), monthlyBaleHeaderKinds);
export const monthlyBaleContract = (view: MonthlyBaleView) => (view === "condensed" ? condensed : detailed);
export const MONTHLY_BALE_FACET_LIMIT = 75;
