// Extracted from ./EmployeeStatementDialog.tsx: the expandable statement lines and their column rules.
import type { Dispatch, SetStateAction } from "react";
import { ChevronDown } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { employeeStatementColumns } from "./employeeStatementColumns";
import type { EmployeeTransaction } from "./payrollTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

type Format = (value: number) => string;

interface StatementTotals {
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  currentBalance: number;
}

interface LinesProps {
  shown: EmployeeTransaction[];
  totals: StatementTotals;
  formatAmount: Format;
  formatDisplayDate: (value: string) => string;
  describe: (txn: EmployeeTransaction) => string;
}

export interface EmployeeStatementLedgerProps {
  transactions: EmployeeTransaction[];
  /** True only when every line came from one complete same-company snapshot. */
  complete: boolean;
  /** Company and employee: a change starts with no rules. */
  scope: string;
  calculatedBalance: string | null | undefined;
  expanded: boolean;
  setExpanded: Dispatch<SetStateAction<boolean>>;
  cleanTxnDesc: (description: string) => string;
  formatAmount: Format;
  formatDisplayDate: (value: string) => string;
}

const amountOf = (txn: EmployeeTransaction) => Number(txn.amount || 0);
const lineKey = (txn: EmployeeTransaction) => txn.entryId || txn.id || `${txn.voucherId}-${txn.date}`;
const dateOf = (txn: EmployeeTransaction, format: (value: string) => string) => (txn.date ? format(txn.date) : "-");

function statementTotals(sorted: EmployeeTransaction[], calculatedBalance: string | null | undefined): StatementTotals {
  const totalDebit = sorted.reduce((sum, txn) => sum + (txn.isDebit ? amountOf(txn) : 0), 0);
  const totalCredit = sorted.reduce((sum, txn) => sum + (!txn.isDebit ? amountOf(txn) : 0), 0);
  const currentBalance = parseFloat(calculatedBalance || "0");
  return { openingBalance: currentBalance - totalCredit + totalDebit, totalDebit, totalCredit, currentBalance };
}

/** Shows `value` when the condition holds, otherwise a dash. */
function AmountOrDash({ show, value, formatAmount }: { show: boolean; value: number; formatAmount: Format }) {
  return show ? <>{formatAmount(value)}</> : <span className="text-muted-foreground">—</span>;
}

function DesktopLines({ shown, totals, formatAmount, formatDisplayDate, describe }: LinesProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { openingBalance, totalDebit, totalCredit, currentBalance } = totals;
  const amountColumn = (id: string, header: string, debit: boolean) => ({
    id,
    header,
    numeric: true,
    className: "font-mono text-sm",
    cell: (txn: EmployeeTransaction) => (
      <AmountOrDash show={txn.isDebit === debit} value={amountOf(txn)} formatAmount={formatAmount} />
    ),
  });
  return (
    <div className="hidden md:block border rounded-md overflow-hidden">
      <DataTable
        mobileLayout="scroll"
        rows={shown}
        rowKey={lineKey}
        rowProps={(txn) => ({ "data-testid": `employee-statement-line-${lineKey(txn)}` })}
        columns={[
          {
            id: "date",
            header: t("payroll.date"),
            className: "font-mono text-sm whitespace-nowrap",
            cell: (txn) => dateOf(txn, formatDisplayDate),
          },
          {
            id: "description",
            header: t("payroll.description"),
            className: "text-sm text-muted-foreground",
            cell: describe,
          },
          amountColumn("debit", t("payroll.debit"), true),
          amountColumn("credit", t("payroll.credit"), false),
        ]}
        headerRows={
          <TableRow className="bg-muted/20 font-medium">
            <TableCell className="text-sm text-muted-foreground" colSpan={2}>
              {t("payroll.openingBalance")}
            </TableCell>
            <TableCell className="text-end font-mono text-sm">
              <AmountOrDash show={openingBalance < 0} value={Math.abs(openingBalance)} formatAmount={formatAmount} />
            </TableCell>
            <TableCell className="text-end font-mono text-sm">
              <AmountOrDash show={openingBalance >= 0} value={openingBalance} formatAmount={formatAmount} />
            </TableCell>
          </TableRow>
        }
        footerRows={
          <>
            <TableRow className="border-t-2 font-semibold bg-muted/40">
              <TableCell colSpan={2} className="text-sm">
                {t("payroll.totalLabel")}
              </TableCell>
              <TableCell className="text-end font-mono text-sm">{formatAmount(totalDebit)}</TableCell>
              <TableCell className="text-end font-mono text-sm">{formatAmount(totalCredit)}</TableCell>
            </TableRow>
            <TableRow className="font-semibold bg-muted/20">
              <TableCell colSpan={3} className="text-sm text-muted-foreground">
                {t("payroll.currentBalance")}
              </TableCell>
              <TableCell className={`text-end font-mono text-sm ${currentBalance >= 0 ? "" : "text-destructive"}`}>
                {formatAmount(Math.abs(currentBalance))}
                {currentBalance < 0 ? ` ${t("payroll.dr")}` : ""}
              </TableCell>
            </TableRow>
          </>
        }
      />
    </div>
  );
}

function PhoneTotals({ totals, formatAmount }: Pick<LinesProps, "totals" | "formatAmount">) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { openingBalance, totalDebit, totalCredit, currentBalance } = totals;
  return (
    <div className="px-3 pt-2 pb-3 space-y-1 border-t-2">
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{t("payroll.openingBalance")}</span>
        <span className="font-mono font-semibold">
          {formatAmount(Math.abs(openingBalance))}
          {openingBalance < 0 ? ` ${t("payroll.dr")}` : ""}
        </span>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{t("payroll.totalDebit")}</span>
        <span className="font-mono font-semibold">{formatAmount(totalDebit)}</span>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{t("payroll.totalCredit")}</span>
        <span className="font-mono font-semibold">{formatAmount(totalCredit)}</span>
      </div>
      <div className="flex justify-between text-sm font-semibold">
        <span>{t("payroll.currentBalance")}</span>
        <span className={`font-mono ${currentBalance >= 0 ? "" : "text-destructive"}`}>
          {formatAmount(Math.abs(currentBalance))}
          {currentBalance < 0 ? ` ${t("payroll.dr")}` : ""}
        </span>
      </div>
    </div>
  );
}

function PhoneLines({ shown, totals, formatAmount, formatDisplayDate, describe }: LinesProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <div className="md:hidden space-y-0 border rounded-md overflow-hidden">
      <div className="divide-y">
        {shown.map((txn) => (
          <div key={lineKey(txn)} className="flex items-start justify-between gap-3 px-3 py-2">
            <div className="flex-1 min-w-0">
              <p className="text-xs text-muted-foreground font-mono">{dateOf(txn, formatDisplayDate)}</p>
              <p className="text-sm truncate">{describe(txn)}</p>
            </div>
            <div className="text-end shrink-0">
              <p className={cn("font-mono text-sm font-medium", !txn.isDebit && "text-success-soft-foreground")}>
                {formatAmount(amountOf(txn))}
              </p>
              <p className="text-xs text-muted-foreground">{txn.isDebit ? t("payroll.drLabel") : t("payroll.cr")}</p>
            </div>
          </div>
        ))}
      </div>
      <PhoneTotals totals={totals} formatAmount={formatAmount} />
    </div>
  );
}

/**
 * The statement lines. Column rules are offered only over a complete statement
 * and narrow the lines on screen; the opening balance, totals and current
 * balance always describe the whole statement.
 */
export function EmployeeStatementLedger(props: EmployeeStatementLedgerProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  const { transactions, complete, scope, calculatedBalance, expanded, setExpanded, cleanTxnDesc } = props;
  const sorted = [...transactions].sort((a, b) => new Date(a.date || "").getTime() - new Date(b.date || "").getTime());
  const rules = useToolbarColumnRules(
    complete ? sorted : [],
    employeeStatementColumns,
    scope,
    "employee-statement",
    t("payroll.employeeStatementFilters")
  );
  const lines: LinesProps = {
    shown: complete ? rules.filteredRows : sorted,
    totals: statementTotals(sorted, calculatedBalance),
    formatAmount: props.formatAmount,
    formatDisplayDate: props.formatDisplayDate,
    describe: (txn) =>
      cleanTxnDesc(txn.narration || txn.voucherDescription || txn.description || txn.voucherType || "-"),
  };
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-sm hover-elevate"
        data-testid="button-toggle-statement"
      >
        <span className="text-muted-foreground">{tNode("payroll.transactionsLabel", { count: sorted.length })}</span>
        <ChevronDown className={cn("h-4 w-4 transition-transform text-muted-foreground", expanded && "rotate-180")} />
      </button>
      {expanded && (
        <div className="space-y-0">
          {rules.controls}
          {rules.noMatches && (
            <p className="py-3 text-center text-sm text-muted-foreground">{t("payroll.noLinesMatchThese")}</p>
          )}
          <DesktopLines {...lines} />
          <PhoneLines {...lines} />
        </div>
      )}
    </div>
  );
}
