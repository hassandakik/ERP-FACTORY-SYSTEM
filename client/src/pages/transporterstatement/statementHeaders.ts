import { parseHeaderOperand, type HeaderKind } from "@shared/columnHeaderConditions";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import type { StatementRow } from "./types";
import { transporterstatementText } from "@/i18n/catalog/transporterstatement";

export const statementFields = ["date", "description", "plate", "debit", "credit", "balance", "due", "status"] as const;
type Field = (typeof statementFields)[number];
export const statementLabels: Readonly<Record<Field, string>> = {
  get date() {
    return transporterstatementText("transporterstatement.date");
  },
  get description() {
    return transporterstatementText("transporterstatement.description");
  },
  get plate() {
    return transporterstatementText("transporterstatement.numberPlate");
  },
  get debit() {
    return transporterstatementText("transporterstatement.debit");
  },
  get credit() {
    return transporterstatementText("transporterstatement.credit");
  },
  get balance() {
    return transporterstatementText("transporterstatement.balance");
  },
  get due() {
    return transporterstatementText("transporterstatement.dateToBePaid");
  },
  get status() {
    return transporterstatementText("transporterstatement.status");
  },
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
    r.status === "paid"
      ? transporterstatementText("transporterstatement.paid")
      : r.status === "partial"
        ? transporterstatementText("transporterstatement.partial")
        : r.status === "unpaid"
          ? transporterstatementText("transporterstatement.unpaid")
          : null,
};
