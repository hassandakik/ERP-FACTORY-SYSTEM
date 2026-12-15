import type { Dispatch, SetStateAction } from "react";
import type { StatementEmployee } from "./payrollContracts";
import type { EmployeeTransaction } from "./payrollTypes";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { User } from "lucide-react";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { EmployeeStatementLedger } from "./EmployeeStatementLedger";

export interface EmployeeStatementDialogProps {
  statementEmployee: StatementEmployee | null;
  setStatementEmployee: (employee: StatementEmployee | null) => void;
  transactionsLoading: boolean;
  employeeTransactions: EmployeeTransaction[];
  /** True only when every line came from one complete same-company snapshot. */
  statementComplete: boolean;
  /** Company and employee of the open statement: a change starts with no column rules. */
  statementScope: string;
  statementExpanded: boolean;
  setStatementExpanded: Dispatch<SetStateAction<boolean>>;
  cleanTxnDesc: (description: string) => string;
}

export function EmployeeStatementDialog({
  statementEmployee,
  setStatementEmployee,
  transactionsLoading,
  employeeTransactions,
  statementComplete,
  statementScope,
  statementExpanded,
  setStatementExpanded,
  cleanTxnDesc,
}: EmployeeStatementDialogProps) {
  const { formatAmount } = useCurrencyContext();
  const { formatDisplayDate } = useDateFormat();

  return (
    <Dialog open={!!statementEmployee} onOpenChange={(open) => !open && setStatementEmployee(null)}>
      <DialogContent className="max-w-4xl w-[95vw] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            {statementEmployee?.firstName} {statementEmployee?.lastName}
            {statementEmployee?.code && (
              <span className="text-sm font-normal text-muted-foreground">({statementEmployee.code})</span>
            )}
          </DialogTitle>
          <p className="text-sm text-muted-foreground">Transaction history and account statement</p>
        </DialogHeader>

        {!transactionsLoading && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2">
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Current Balance</p>
              <p className="font-mono font-semibold text-sm mt-1">
                {formatAmount(parseFloat(statementEmployee?.calculatedBalance || "0"))}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {parseFloat(statementEmployee?.calculatedBalance || "0") >= 0 ? "Owed to employee" : "Advance taken"}
              </p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Total Deposited</p>
              <p className="font-mono font-semibold text-sm mt-1">
                {formatAmount(
                  employeeTransactions.filter((t) => !t.isDebit).reduce((s, t) => s + Number(t.amount || 0), 0)
                )}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">Credits</p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Total Withdrawn</p>
              <p className="font-mono font-semibold text-sm mt-1">
                {formatAmount(
                  employeeTransactions.filter((t) => t.isDebit).reduce((s, t) => s + Number(t.amount || 0), 0)
                )}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">Debits</p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Transactions</p>
              <p className="font-mono font-semibold text-sm mt-1">{employeeTransactions.length}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Total entries</p>
            </div>
          </div>
        )}

        <div className="mt-2">
          {transactionsLoading ? (
            <div className="space-y-2">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : employeeTransactions.length === 0 ? (
            <div className="text-center py-6 text-muted-foreground text-sm">
              No transactions found for this employee
            </div>
          ) : (
            <EmployeeStatementLedger
              transactions={employeeTransactions}
              complete={statementComplete}
              scope={statementScope}
              calculatedBalance={statementEmployee?.calculatedBalance}
              expanded={statementExpanded}
              setExpanded={setStatementExpanded}
              cleanTxnDesc={cleanTxnDesc}
              formatAmount={formatAmount}
              formatDisplayDate={formatDisplayDate}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
