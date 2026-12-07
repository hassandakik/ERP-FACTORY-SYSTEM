import { formatUsd } from "@/lib/moneyDisplay";
import { TableCell } from "@/components/ui/table";
import { fmt } from "../utils";
import type { PayrollRecord } from "../types";

function days(value: PayrollRecord["presentDays"]) {
  if (value == null) return "—";
  return Number.isInteger(Number(value)) ? Number(value).toFixed(0) : value;
}

export function BatchPayrollAmounts({
  payroll,
  pendingBonus,
  setBonusPayrollId,
}: {
  payroll: PayrollRecord;
  pendingBonus: number;
  setBonusPayrollId: (id: number) => void;
}) {
  return (
    <>
      {" "}
      <TableCell className="text-center font-mono text-sm" data-testid={`text-present-${payroll.id}`}>
        {days(payroll.presentDays)}
      </TableCell>
      <TableCell className="text-center font-mono text-sm" data-testid={`text-absent-${payroll.id}`}>
        {days(payroll.absentDays)}
      </TableCell>
      <TableCell className="text-right">
        <div className="font-mono text-sm font-semibold">{formatUsd(payroll.productionBonus || "0", 2)}</div>
        {pendingBonus > 0 && (
          <button
            type="button"
            className="mt-1 text-[11px] font-medium text-amber-600 underline-offset-2 hover:underline dark:text-amber-400"
            onClick={() => setBonusPayrollId(payroll.id)}
            data-testid={`button-pending-production-bonus-${payroll.id}`}
          >
            +{formatUsd(pendingBonus, 2)} pending
          </button>
        )}
      </TableCell>
      <TableCell className="text-right font-mono text-sm">{formatUsd(payroll.otherBonuses || "0", 2)}</TableCell>
      <TableCell className="text-right font-mono text-sm" data-testid={`text-deductions-${payroll.id}`}>
        {parseFloat(payroll.deductions || "0") > 0 ? (
          <span className="text-destructive">-${fmt(payroll.deductions)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="text-right font-mono text-sm" data-testid={`text-advances-${payroll.id}`}>
        {parseFloat(payroll.advances || "0") > 0 ? (
          <span className="text-amber-600 dark:text-amber-400">-${fmt(payroll.advances)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="text-right font-mono text-sm font-semibold">{formatUsd(payroll.netSalary, 2)}</TableCell>
    </>
  );
}
