import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { TableCell } from "@/components/ui/table";
import type { PayrollRecord } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { TableTotals } from "@/components/ui/table-totals";
import { sumRows } from "@/lib/sumRows";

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
  const { tNode } = useModuleTranslation(factoryPayrollCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <>
      {" "}
      <TableCell className="text-center font-mono text-sm" data-testid={`text-present-${payroll.id}`}>
        {days(payroll.presentDays)}
      </TableCell>
      <TableCell className="text-center font-mono text-sm" data-testid={`text-absent-${payroll.id}`}>
        {days(payroll.absentDays)}
      </TableCell>
      <TableCell className="text-end">
        <div className="font-mono text-sm font-semibold">{formatDisplayUsd(payroll.productionBonus || "0", 2)}</div>
        {pendingBonus > 0 && (
          <button
            type="button"
            className="mt-1 text-[11px] font-medium text-warning-soft-foreground underline-offset-2 hover:underline"
            onClick={() => setBonusPayrollId(payroll.id)}
            data-testid={`button-pending-production-bonus-${payroll.id}`}
          >
            {tNode("factory-payroll.pending", { pendingBonus: formatDisplayUsd(pendingBonus, 2) })}
          </button>
        )}
      </TableCell>
      <TableCell className="text-end font-mono text-sm">{formatDisplayUsd(payroll.otherBonuses || "0", 2)}</TableCell>
      <TableCell className="text-end font-mono text-sm" data-testid={`text-deductions-${payroll.id}`}>
        {parseFloat(payroll.deductions || "0") > 0 ? (
          <span className="text-destructive">-{formatDisplayUsd(payroll.deductions, 2)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="text-end font-mono text-sm" data-testid={`text-advances-${payroll.id}`}>
        {parseFloat(payroll.advances || "0") > 0 ? (
          <span className="text-warning-soft-foreground">-{formatDisplayUsd(payroll.advances, 2)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="text-end font-mono text-sm font-semibold">
        {formatDisplayUsd(payroll.netSalary, 2)}
      </TableCell>
    </>
  );
}

/** Bonuses, deductions, advances and net pay of the listed payrolls. */
export function BatchPayrollTotals({ payrolls }: { payrolls: readonly PayrollRecord[] }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const taken = (amount: number) => (amount > 0 ? `-${formatDisplayUsd(amount, 2)}` : "—");
  if (payrolls.length === 0) return null;
  return (
    <TableTotals
      labelSpan={4}
      totals={[
        formatDisplayUsd(
          sumRows(payrolls, (payroll) => payroll.productionBonus),
          2
        ),
        formatDisplayUsd(
          sumRows(payrolls, (payroll) => payroll.otherBonuses),
          2
        ),
        taken(sumRows(payrolls, (payroll) => payroll.deductions)),
        taken(sumRows(payrolls, (payroll) => payroll.advances)),
        formatDisplayUsd(
          sumRows(payrolls, (payroll) => payroll.netSalary),
          2
        ),
      ]}
      trailing={3}
    />
  );
}

export const hasProductionBonusActivity = (payroll: PayrollRecord, pendingBonus: number) =>
  Number(payroll.suggestedProductionBonus || 0) > 0 ||
  Number(payroll.productionBonus || 0) > 0 ||
  pendingBonus > 0 ||
  Number(payroll.rejectedProductionBonus || 0) > 0;
