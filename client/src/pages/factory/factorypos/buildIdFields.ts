import type { ParsedExpense } from "./types";

export function buildIdFields(e: ParsedExpense) {
  return {
    id: String(Date.now() + Math.random()),
    accountId: String(e.accountId),
    description: e.description || "",
    amount: String(e.amount),
  };
}
