import type { StatementDisplayRow } from "./factorySupplierTypes";

export function amountPresentation(row: StatementDisplayRow) {
  return row.type !== "payment" &&
    row.type !== "purchase" &&
    row.type !== "freight" &&
    row.type !== "commission" &&
    row.amountIsNeg
    ? "−"
    : "";
}

export function rowClass(row: StatementDisplayRow) {
  return row.optional
    ? "text-muted-foreground line-through"
    : row.type === "payment"
      ? "text-success-soft-foreground"
      : row.type === "purchase" || row.type === "freight" || row.type === "commission"
        ? "text-destructive-soft-foreground"
        : row.amountIsNeg
          ? "text-destructive"
          : "";
}
