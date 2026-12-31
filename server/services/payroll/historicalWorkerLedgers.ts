import { companyHasRule } from "../company-rules/companyRuleRegistry";
import { historicalWorkers } from "./verifiedFactoryWorkerLedgerBindings";

export function historicalWorkerExpense(companyId: number, workerId: number, parentId: number) {
  if (!companyHasRule(companyId, "factory_payroll_history")) return undefined;
  const row = historicalWorkers.find((r) => r[0] === workerId && r[1] === parentId);
  return row ? { companyId, id: row[2], code: row[3], accountType: row[4] } : undefined;
}

export function workerExpenseCode(workerId: number, kind: "salary" | "bonus") {
  return `FACTORY-WORKER-${kind.toUpperCase()}-${workerId}`;
}

export function historicalWorkerLedgerOwner(companyId: number, ledgerId: number) {
  return companyHasRule(companyId, "factory_payroll_history")
    ? historicalWorkers.find((r) => r[2] === ledgerId)?.[0]
    : undefined;
}
