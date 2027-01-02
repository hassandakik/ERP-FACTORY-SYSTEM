import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { payrollCatalog } from "@/i18n/catalog/payroll";
import { shellText } from "@/i18n/catalog/shell";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { avatarColor } from "@/lib/avatars";
import { sumRows } from "@/lib/sumRows";
import { cn } from "@/lib/utils";
import { currentEmployeeSalaryUsd } from "@shared/nativeEmployeeSalary";
import { NativeSalaryDisplay } from "./NativeSalaryDisplay";
import type { PayrollEmployee } from "./payrollContracts";

/** Columns shared by the heading, the rows and the total of the employees list. */
export const EMPLOYEE_GRID = "sm:grid-cols-[minmax(180px,1.5fr)_110px_100px_100px_100px_100px_80px_140px]";

type FormatAmount = ReturnType<typeof useCurrencyContext>["formatAmount"];

/** One figure: with its own label on phones, under the column heading from tablets up. */
function Figure({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 sm:text-end">
      <p className="text-[11px] font-medium text-muted-foreground sm:hidden">{label}</p>
      <p className={cn("text-sm tabular-nums", className)}>{children}</p>
    </div>
  );
}

const amountOf = (value: string | null | undefined) => parseFloat(value || "0");

/** Department, salary, movements, balance and status of one employee. */
export function EmployeeFigures({ employee, formatAmount }: { employee: PayrollEmployee; formatAmount: FormatAmount }) {
  const { t } = useModuleTranslation(payrollCatalog);
  const balance = amountOf(employee.calculatedBalance);
  const deposits = amountOf(employee.totalDeposits);
  const withdrawals = amountOf(employee.totalWithdrawals);
  return (
    <>
      <div className="min-w-0">
        {employee.department ? (
          <Badge variant="outline" className={cn("max-w-full truncate", avatarColor(employee.department))}>
            {employee.department}
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground">{t("payroll.noDepartment")}</span>
        )}
      </div>
      <Figure label={t("payroll.salary")}>
        {employee.monthlySalaryZmw != null ? (
          <NativeSalaryDisplay employee={employee} />
        ) : (
          formatAmount(amountOf(employee.monthlySalary))
        )}
      </Figure>
      <Figure
        label={t("payroll.deposits")}
        className={deposits ? "font-semibold text-success-soft-foreground" : "text-muted-foreground"}
      >
        {formatAmount(deposits)}
      </Figure>
      <Figure
        label={t("payroll.withdrawals")}
        className={withdrawals ? "font-semibold text-destructive-soft-foreground" : "text-muted-foreground"}
      >
        {formatAmount(withdrawals)}
      </Figure>
      <Figure
        label={t("payroll.balance")}
        className={cn("font-semibold", balance < 0 && "text-destructive-soft-foreground")}
      >
        {formatAmount(balance)}
      </Figure>
      <div>
        <Badge variant={employee.active ? "success" : "secondary"}>
          {employee.active ? t("payroll.active") : t("payroll.inactive")}
        </Badge>
      </div>
    </>
  );
}

/** The total of the listed employees, on the same columns as their rows. */
export function EmployeesTotalsRow({
  employees,
  formatAmount,
}: {
  employees: readonly PayrollEmployee[];
  formatAmount: FormatAmount;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { exchangeRate } = useCurrencyContext();
  const salaries = sumRows(employees, (employee) => currentEmployeeSalaryUsd(employee, exchangeRate));
  return (
    <div
      data-table-totals=""
      className={`grid grid-cols-2 items-center gap-3 border-t bg-muted/60 px-4 py-3 font-semibold sm:px-5 ${EMPLOYEE_GRID}`}
      data-testid="row-employees-total"
    >
      <p className="col-span-2 text-sm">{shellText("shell.total")}</p>
      <Figure label={t("payroll.salary")}>{formatAmount(salaries)}</Figure>
      <Figure label={t("payroll.deposits")}>
        {formatAmount(sumRows(employees, (employee) => employee.totalDeposits))}
      </Figure>
      <Figure label={t("payroll.withdrawals")}>
        {formatAmount(sumRows(employees, (employee) => employee.totalWithdrawals))}
      </Figure>
      <Figure label={t("payroll.balance")}>
        {formatAmount(sumRows(employees, (employee) => employee.calculatedBalance))}
      </Figure>
    </div>
  );
}
