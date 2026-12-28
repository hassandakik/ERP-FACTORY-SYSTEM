import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { payrollCatalog } from "@/i18n/catalog/payroll";
import { shellText } from "@/i18n/catalog/shell";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { sumRows } from "@/lib/sumRows";
import { cn } from "@/lib/utils";
import type { PayrollWorker, WorkersTableProps } from "./WorkerRowActions";

type FormatAmount = WorkersTableProps["formatAmount"];
type WorkersTotalsProps = { workers: readonly PayrollWorker[]; formatAmount: FormatAmount };

/** Shows a salary in the kwacha it was agreed in when kwacha is being viewed. */
export function useWorkerSalary(formatAmount: FormatAmount) {
  const { selectedCurrency, formatTransactionAmount } = useCurrencyContext();
  return (worker: Pick<PayrollWorker, "monthlySalary" | "monthlySalaryZmw">) =>
    selectedCurrency === "ZMW" && worker.monthlySalaryZmw != null
      ? formatTransactionAmount(worker.monthlySalaryZmw, "ZMW")
      : formatAmount(parseFloat(worker.monthlySalary || "0"));
}

function useWorkersTotals({ workers, formatAmount }: WorkersTotalsProps) {
  const showSalary = useWorkerSalary(formatAmount);
  // Agreed kwacha salaries only add up when every worker has one; otherwise the converted total is shown.
  const allInKwacha = workers.every((worker) => worker.monthlySalaryZmw != null);
  return {
    salary: showSalary({
      monthlySalary: String(sumRows(workers, (worker) => worker.monthlySalary)),
      monthlySalaryZmw: allInKwacha ? String(sumRows(workers, (worker) => worker.monthlySalaryZmw)) : null,
    }),
    advances: sumRows(workers, (worker) => worker.advanceInfo?.total),
    deductions: sumRows(workers, (worker) => worker.deductionInfo?.total),
  };
}

/** Total bar under the wide workers list, on the same grid as its rows. */
export function WorkersTotalsRow(props: WorkersTotalsProps) {
  const totals = useWorkersTotals(props);
  return (
    <div
      data-table-totals=""
      className="grid grid-cols-[44px_minmax(220px,1.5fr)_110px_110px_110px_145px_150px] items-center gap-3 border-t-2 bg-muted px-4 py-2.5 text-sm font-semibold"
    >
      <span />
      <span>{shellText("shell.total")}</span>
      <span className="font-mono">{totals.salary}</span>
      <span className="font-mono">{props.formatAmount(totals.advances)}</span>
      <span className="font-mono">{props.formatAmount(totals.deductions)}</span>
    </div>
  );
}

/** The same totals as the last card of the phone list. */
export function WorkersTotalsCard(props: WorkersTotalsProps) {
  const totals = useWorkersTotals(props);
  return (
    <div data-table-totals="" className="space-y-2 bg-muted p-4 font-semibold">
      <p>{shellText("shell.total")}</p>
      <WorkerFigures {...totals} formatAmount={props.formatAmount} />
    </div>
  );
}

/** Salary, advances and deductions side by side on a phone. */
export function WorkerFigures({
  salary,
  advances,
  deductions,
  formatAmount,
}: {
  salary: string;
  advances: number;
  deductions: number;
  formatAmount: FormatAmount;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  const figures = [
    { label: t("payroll.salary"), text: salary, tone: "font-medium" },
    {
      label: t("payroll.advances"),
      text: advances > 0 ? formatAmount(advances) : "—",
      tone: advances > 0 ? "text-destructive" : "text-muted-foreground",
    },
    {
      label: t("payroll.deductions"),
      text: deductions > 0 ? formatAmount(deductions) : "—",
      tone: deductions > 0 ? "text-warning-soft-foreground" : "text-muted-foreground",
    },
  ];
  return (
    <div className="grid grid-cols-1 gap-3 rounded-xl bg-muted/20 p-3 min-[400px]:grid-cols-3">
      {figures.map((figure) => (
        <div key={figure.label}>
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{figure.label}</p>
          <p className={cn("mt-1 font-mono text-sm", figure.tone)}>{figure.text}</p>
        </div>
      ))}
    </div>
  );
}
