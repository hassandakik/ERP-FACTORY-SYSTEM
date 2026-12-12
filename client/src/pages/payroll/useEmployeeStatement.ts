import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchEmployeeTransactionsPayload } from "@/lib/api/payrollReads";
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

export interface EmployeeStatementController {
  openStatement: (employee: StatementEmployee) => void;
  dialogProps: EmployeeStatementDialogProps;
}

/** The employee/worker statement dialog: which person is open, and their ledger lines. */
export function useEmployeeStatement(): EmployeeStatementController {
  const [statementEmployee, setStatementEmployeeState] = useState<StatementEmployee | null>(null);
  const [statementExpanded, setStatementExpanded] = useState(false);

  // Opening a statement always starts collapsed.
  const setStatementEmployee = (employee: StatementEmployee | null) => {
    setStatementEmployeeState(employee);
    if (employee) setStatementExpanded(false);
  };

  const { data: employeeTransactions = [], isLoading: transactionsLoading } = useQuery<EmployeeTransaction[]>({
    queryKey: ["/api/accounts/employee", statementEmployee?.id],
    queryFn: async () =>
      statementEmployee ? toEmployeeTransactions(await fetchEmployeeTransactionsPayload(statementEmployee.id)) : [],
    enabled: !!statementEmployee,
  });

  return {
    openStatement: setStatementEmployee,
    dialogProps: {
      statementEmployee,
      setStatementEmployee,
      transactionsLoading,
      employeeTransactions,
      statementExpanded,
      setStatementExpanded,
      cleanTxnDesc,
    },
  };
}
