import type { Dispatch, SetStateAction } from "react";
import type { StatementEmployee } from "./payrollContracts";
import type { EmployeeTransaction } from "./payrollTypes";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { User } from "lucide-react";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { EmployeeStatementLedger } from "./EmployeeStatementLedger";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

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

/** Whose statement is open. */
function EmployeeStatementTitle({ statementEmployee }: { statementEmployee: StatementEmployee | null }) {
  return (
    <DialogTitle className="flex items-center gap-2">
      <User className="h-5 w-5" />
      {statementEmployee?.firstName} {statementEmployee?.lastName}
      {statementEmployee?.code && (
        <span className="text-sm font-normal text-muted-foreground">({statementEmployee.code})</span>
      )}
    </DialogTitle>
  );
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
  const { t: mt } = useModuleTranslation(payrollCatalog);
  const { formatAmount } = useCurrencyContext();
  const { formatDisplayDate } = useDateFormat();

  return (
    <Dialog open={!!statementEmployee} onOpenChange={(open) => !open && setStatementEmployee(null)}>
      <DialogContent className="max-w-4xl w-[95vw] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <EmployeeStatementTitle statementEmployee={statementEmployee} />
          <p className="text-sm text-muted-foreground">{mt("payroll.transactionHistoryAndAccount")}</p>
        </DialogHeader>

        {!transactionsLoading && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2">
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">{mt("payroll.currentBalance")}</p>
              <p className="font-mono font-semibold text-sm mt-1">
                {formatAmount(parseFloat(statementEmployee?.calculatedBalance || "0"))}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {parseFloat(statementEmployee?.calculatedBalance || "0") >= 0
                  ? mt("payroll.owedToEmployee")
                  : mt("payroll.advanceTaken")}
              </p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">{mt("payroll.totalDeposited")}</p>
              <p className="font-mono font-semibold text-sm mt-1">
                {formatAmount(
                  employeeTransactions.filter((t) => !t.isDebit).reduce((s, t) => s + Number(t.amount || 0), 0)
                )}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{mt("payroll.credits")}</p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">{mt("payroll.totalWithdrawn")}</p>
              <p className="font-mono font-semibold text-sm mt-1">
                {formatAmount(
                  employeeTransactions.filter((t) => t.isDebit).reduce((s, t) => s + Number(t.amount || 0), 0)
                )}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{mt("payroll.debits")}</p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">{mt("payroll.transactions")}</p>
              <p className="font-mono font-semibold text-sm mt-1">{employeeTransactions.length}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{mt("payroll.totalEntries")}</p>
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
            <div className="text-center py-6 text-muted-foreground text-sm">{mt("payroll.noTransactionsFoundFor")}</div>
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
