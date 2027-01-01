import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { PayrollRecord } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";
import { sumRows } from "@/lib/sumRows";
import { type DataTableColumn } from "@/components/ui/data-table";
import { formatDate } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { STATUS_CONFIG } from "../utils";

function days(value: PayrollRecord["presentDays"]) {
  if (value == null) return "—";
  return Number.isInteger(Number(value)) ? Number(value).toFixed(0) : value;
}

export function pendingProductionBonus(payroll: PayrollRecord): number {
  const value = Number(payroll.pendingProductionBonus ?? 0);
  return Number.isFinite(value) ? value : 0;
}

/** Whether a payroll still waits for its pay: not paid and no production bonus to review. */
export function isPayable(payroll: PayrollRecord, recordChangesAllowed: boolean): boolean {
  return recordChangesAllowed && payroll.status !== "PAID" && pendingProductionBonus(payroll) <= 0;
}

export const hasProductionBonusActivity = (payroll: PayrollRecord, pendingBonus: number) =>
  Number(payroll.suggestedProductionBonus || 0) > 0 ||
  Number(payroll.productionBonus || 0) > 0 ||
  pendingBonus > 0 ||
  Number(payroll.rejectedProductionBonus || 0) > 0;

type PayrollColumn = DataTableColumn<PayrollRecord>;
type Money = ReturnType<typeof useDisplayUsdFormatter>;

function ProductionBonus({
  payroll,
  fmt,
  setBonusPayrollId,
}: {
  payroll: PayrollRecord;
  fmt: Money;
  setBonusPayrollId: (id: number) => void;
}) {
  const { tNode } = useModuleTranslation(factoryPayrollCatalog);
  const pendingBonus = pendingProductionBonus(payroll);
  return (
    <>
      <div className="font-mono text-sm font-semibold">{fmt(payroll.productionBonus || "0", 2)}</div>
      {pendingBonus > 0 && (
        <button
          type="button"
          className="mt-1 text-[11px] font-medium text-warning-soft-foreground underline-offset-2 hover:underline"
          onClick={() => setBonusPayrollId(payroll.id)}
          data-testid={`button-pending-production-bonus-${payroll.id}`}
        >
          {tNode("factory-payroll.pending", { pendingBonus: fmt(pendingBonus, 2) })}
        </button>
      )}
    </>
  );
}

function dayColumns(t: typeof factoryPayrollText): PayrollColumn[] {
  return [
    {
      id: "present",
      header: t("factory-payroll.present"),
      align: "center",
      className: "font-mono text-sm",
      cellProps: (payroll) => ({ "data-testid": `text-present-${payroll.id}` }),
      cell: (payroll) => days(payroll.presentDays),
    },
    {
      id: "absent",
      header: t("factory-payroll.absent"),
      align: "center",
      className: "font-mono text-sm",
      cellProps: (payroll) => ({ "data-testid": `text-absent-${payroll.id}` }),
      cell: (payroll) => days(payroll.absentDays),
    },
  ];
}

/** Money kept from the pay, shown with a minus sign. */
function takenColumn(id: "deductions" | "advances", header: string, tone: string, fmt: Money): PayrollColumn {
  return {
    id,
    header,
    numeric: true,
    className: "font-mono text-sm",
    cellProps: (payroll) => ({ "data-testid": `text-${id}-${payroll.id}` }),
    cell: (payroll) =>
      parseFloat(payroll[id] || "0") > 0 ? (
        <span className={tone}>-{fmt(payroll[id], 2)}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
    total: (payrolls) => {
      const amount = sumRows(payrolls, (payroll) => payroll[id]);
      return amount > 0 ? `-${fmt(amount, 2)}` : "—";
    },
  };
}

/** Days, bonuses, deductions, advances and net pay of the listed payrolls, with their totals. */
export function batchPayrollAmountColumns(
  t: typeof factoryPayrollText,
  fmt: Money,
  setBonusPayrollId: (id: number) => void
): PayrollColumn[] {
  return [
    ...dayColumns(t),
    {
      id: "productionBonus",
      header: t("factory-payroll.productionBonus"),
      numeric: true,
      cell: (payroll) => <ProductionBonus payroll={payroll} fmt={fmt} setBonusPayrollId={setBonusPayrollId} />,
      total: (payrolls) =>
        fmt(
          sumRows(payrolls, (payroll) => payroll.productionBonus),
          2
        ),
    },
    {
      id: "otherBonus",
      header: t("factory-payroll.otherBonus"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (payroll) => fmt(payroll.otherBonuses || "0", 2),
      total: (payrolls) =>
        fmt(
          sumRows(payrolls, (payroll) => payroll.otherBonuses),
          2
        ),
    },
    takenColumn("deductions", t("factory-payroll.deductions"), "text-destructive", fmt),
    takenColumn("advances", t("factory-payroll.advances"), "text-warning-soft-foreground", fmt),
    {
      id: "net",
      header: t("factory-payroll.net"),
      numeric: true,
      className: "font-mono text-sm font-semibold",
      cell: (payroll) => fmt(payroll.netSalary, 2),
      total: (payrolls) =>
        fmt(
          sumRows(payrolls, (payroll) => payroll.netSalary),
          2
        ),
    },
  ];
}

export function paymentColumns(t: typeof factoryPayrollText): DataTableColumn<PayrollRecord>[] {
  return [
    {
      id: "status",
      header: t("factory-payroll.status"),
      cell: (payroll) => {
        const cfg = STATUS_CONFIG[payroll.status] || STATUS_CONFIG.DRAFT;
        return (
          <Badge variant="secondary" className={`no-default-active-elevate text-xs ${cfg.className}`}>
            {cfg.label}
          </Badge>
        );
      },
    },
    {
      id: "paidOn",
      header: t("factory-payroll.paidOn"),
      className: "text-sm text-muted-foreground",
      cell: (payroll) => formatDate(payroll.paidAt, { placeholder: "—" }),
    },
  ];
}

export function workerColumn(t: typeof factoryPayrollText): DataTableColumn<PayrollRecord> {
  return {
    id: "worker",
    header: t("factory-payroll.worker"),
    phone: "title",
    cell: ({ worker, workerId }) => (
      <div>
        <p className="text-sm font-medium">
          {worker?.fullName || t("factory-payroll.worker2", { workerId: String(workerId) })}
        </p>
        {worker?.position && <p className="text-xs text-muted-foreground">{worker.position}</p>}
      </div>
    ),
  };
}
