import { useState } from "react";
import { defined } from "@shared/defined";
import { useQuery } from "@tanstack/react-query";
import { fetchEmployeeTransactionsPayload, readCompleteEmployeeTransactions } from "@/lib/api/payrollReads";
import type { EmployeeStatementDialogProps } from "./EmployeeStatementDialog";
import type { StatementEmployee } from "./payrollContracts";
import type { EmployeeTransaction } from "./payrollTypes";
import { cleanTxnDesc } from "./payrollUtils";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Normalises `/api/accounts/employee/:id/transactions` (array or `{ transactions }`) into signed lines. */
export function toEmployeeTransactions(payload: unknown): EmployeeTransaction[] {
  const raw = Array.isArray(payload)
    ? payload
    : isRecord(payload) && Array.isArray(payload.transactions)
      ? payload.transactions
      : [];
  return raw.filter(isRecord).map((txn) => {
    const dr = Number(txn.debitAmount ?? txn.debit ?? 0) || 0;
    const cr = Number(txn.creditAmount ?? txn.credit ?? 0) || 0;
    const isDebit = dr > 0;
    return {
      ...txn,
      amount: isDebit ? dr : cr,
      isDebit,
      date: String(txn.voucherDate ?? txn.date ?? ""),
    };
  });
}

interface EmployeeStatementLines {
  transactions: EmployeeTransaction[];
  /** True only when every line came from one complete same-company snapshot. */
  complete: boolean;
}

/**
 * Reads the complete statement when the active company allows it, so column
 * rules see every line. If the server refuses the complete read, the dialog
 * shows the previous read unchanged and offers no column rules.
 */
async function readEmployeeStatement(
  employeeId: number,
  companyId: number | null,
  signal?: AbortSignal
): Promise<EmployeeStatementLines> {
  if (companyId) {
    const rows = await readCompleteEmployeeTransactions(employeeId, companyId, signal);
    if (rows) return { transactions: toEmployeeTransactions(rows), complete: true };
  }
  return { transactions: toEmployeeTransactions(await fetchEmployeeTransactionsPayload(employeeId)), complete: false };
}

export interface EmployeeStatementController {
  openStatement: (employee: StatementEmployee) => void;
  dialogProps: EmployeeStatementDialogProps;
}

/**
 * The employee/worker statement dialog: which person is open, and their ledger lines.
 * `companyId` is the active company of the Payroll page; without one the
 * dialog keeps the previous read and offers no column rules.
 */
export function useEmployeeStatement(companyId?: number | null): EmployeeStatementController {
  const [statementEmployee, setStatementEmployeeState] = useState<StatementEmployee | null>(null);
  const [statementExpanded, setStatementExpanded] = useState(false);

  // Opening a statement always starts collapsed.
  const setStatementEmployee = (employee: StatementEmployee | null) => {
    setStatementEmployeeState(employee);
    if (employee) setStatementExpanded(false);
  };

  const { data, isLoading: transactionsLoading } = useQuery<EmployeeStatementLines>({
    queryKey: ["/api/accounts/employee", statementEmployee?.id, companyId],
    queryFn: ({ signal }) =>
      readEmployeeStatement(defined(statementEmployee, "statement employee").id, companyId ?? null, signal),
    enabled: !!statementEmployee,
  });

  return {
    openStatement: setStatementEmployee,
    dialogProps: {
      statementEmployee,
      setStatementEmployee,
      transactionsLoading,
      employeeTransactions: data?.transactions ?? [],
      statementComplete: data?.complete ?? false,
      statementScope: [companyId ?? "", statementEmployee?.id ?? ""].join(":"),
      statementExpanded,
      setStatementExpanded,
      cleanTxnDesc,
    },
  };
}
