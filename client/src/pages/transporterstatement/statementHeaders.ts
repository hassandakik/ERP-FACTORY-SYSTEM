import { parseHeaderOperand, type HeaderKind } from "@shared/columnHeaderConditions";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import type { StatementRow } from "./types";

export const statementFields = ["date", "description", "plate", "debit", "credit", "balance", "due", "status"] as const;
type Field = (typeof statementFields)[number];
export const statementLabels: Readonly<Record<Field, string>> = {
  date: "Date",
  description: "Description",
  plate: "Number Plate",
  debit: "Debit",
  credit: "Credit",
  balance: "Balance",
  due: "Date to be Paid",
  status: "Status",
};
export const statementKinds: Readonly<Record<Field, HeaderKind>> = {
  date: "date",
  description: "text",
  plate: "text",
  debit: "number",
  credit: "number",
  balance: "number",
  due: "date",
  status: "text",
};
const date = (v: string | null) => (v && parseHeaderOperand("date", v) !== null ? v : null);
function number(v: string | null, zeroIsBlank = false) {
  if (!v) return null;
  const n = parseHeaderOperand("number", v);
  if (n === null || (zeroIsBlank && n === 0)) return null;
  return String(n);
}
export const statementValues: ColumnValues<StatementRow, Field> = {
  date: (r) => date(r.date),
  description: (r) => r.description || r.narration || r.voucherNumber || null,
  plate: (r) => r.numberPlate || r.containerNumber || null,
  debit: (r) => number(r.debit, true),
  credit: (r) => number(r.credit, true),
  balance: (r) => number(r.runningBalance),
  due: (r) => date(r.dateToBePaid),
  status: (r) =>
    r.status === "paid" ? "Paid" : r.status === "partial" ? "Partial" : r.status === "unpaid" ? "Unpaid" : null,
};
