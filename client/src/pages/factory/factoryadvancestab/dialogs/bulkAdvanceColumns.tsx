// Columns of the bulk advance table (./BulkAdvanceWorkerAmountsTable.tsx).
import { DuePeriod } from "./DuePeriod";
import { Info } from "lucide-react";
import type { useAdvancesModel } from "../advances/useAdvancesModel";
import { NumericInput } from "@/components/ui/numeric-input";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { factoryPayrollText, FactoryPayrollMessage } from "@/i18n/catalog/factory-payroll";
import { type DataTableColumn } from "@/components/ui/data-table";
import { type MouseEvent } from "react";

export type AdvancesModel = ReturnType<typeof useAdvancesModel>;

export type AmountDueRecord = Record<
  number,
  {
    periodStart: string;
    periodEnd: string;
    base: number;
    transport: number;
    absenceDays: number;
    presentDays: number;
    attendanceRecorded: boolean;
    pendingDeductions: number;
    advanceDeducted: number;
    net: number;
    lastPaidThrough: string | null;
  }
>;

/** How the amount due today was worked out. */
function DueBreakdown({ due, fmt }: { due: AmountDueRecord[number]; fmt: ReturnType<typeof useDisplayUsdFormatter> }) {
  return (
    <>
      <p className="font-semibold text-foreground mb-1">
        <FactoryPayrollMessage k="factory-payroll.dueToday" />
      </p>
      <p className="text-[11px] text-muted-foreground mb-3 leading-relaxed">
        <DuePeriod due={due} />
      </p>
      <div className="space-y-1.5">
        <div className="flex justify-between">
          <span className="text-muted-foreground">
            <FactoryPayrollMessage k="factory-payroll.baseSalary" />
          </span>
          <span className="font-mono">{fmt(due.base)}</span>
        </div>
        {due.transport > 0 && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              <FactoryPayrollMessage k="factory-payroll.transport" />
            </span>
            <span className="font-mono">+{fmt(due.transport)}</span>
          </div>
        )}
        {due.attendanceRecorded && (
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>
              <FactoryPayrollMessage k="factory-payroll.paidDaysAbsentDays" />
            </span>
            <span className="font-mono">
              {due.presentDays} / {due.absenceDays}
            </span>
          </div>
        )}
        {due.pendingDeductions > 0 && (
          <div className="flex justify-between text-destructive-soft-foreground">
            <span>
              <FactoryPayrollMessage k="factory-payroll.otherDeductions" />
            </span>
            <span className="font-mono">−{fmt(due.pendingDeductions)}</span>
          </div>
        )}
        {due.advanceDeducted > 0 && (
          <div className="flex justify-between text-warning-soft-foreground">
            <span>
              <FactoryPayrollMessage k="factory-payroll.advanceDeducted" />
            </span>
            <span className="font-mono">−{fmt(due.advanceDeducted)}</span>
          </div>
        )}
        <div className="flex justify-between border-t pt-1.5 font-semibold">
          <span>
            <FactoryPayrollMessage k="factory-payroll.netDue2" />
          </span>
          <span className={`font-mono ${due.net > 0 ? "text-success-soft-foreground" : "text-muted-foreground"}`}>
            {fmt(due.net)}
          </span>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground/50 mt-2 leading-relaxed">
        {due.attendanceRecorded ? (
          <FactoryPayrollMessage k="factory-payroll.payrollAttendanceAndDeductions" />
        ) : (
          <FactoryPayrollMessage k="factory-payroll.payrollDefaultCalculationNo" />
        )}
      </p>
    </>
  );
}

function AdvanceDue({
  due,
  w,
  fmt,
}: {
  due: AmountDueRecord[number];
  w: BulkWorker;
  fmt: ReturnType<typeof useDisplayUsdFormatter>;
}) {
  return (
    <>
      {!due ? (
        <span className="text-muted-foreground/40">—</span>
      ) : (
        <Popover>
          <PopoverTrigger asChild>
            <button
              className={[
                "flex items-center gap-1 ms-auto rounded-sm px-1.5 py-0.5 transition-colors",
                "hover:bg-muted/60 cursor-pointer select-none",
                due.net > 0 ? "text-success-soft-foreground" : "text-muted-foreground/50",
              ].join(" ")}
              data-testid={`button-bulk-net-due-${w.id}`}
            >
              {due.net !== 0 ? fmt(due.net) : <FactoryPayrollMessage k="factory-payroll.paidUp" />}
              <Info className="h-3 w-3 opacity-50 shrink-0" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            aria-label={factoryPayrollText("factory-payroll.dueToday")}
            className="w-64 p-3 text-sm"
            align="end"
            side="left"
          >
            <DueBreakdown due={due} fmt={fmt} />
          </PopoverContent>
        </Popover>
      )}
    </>
  );
}

interface BulkColumnsContext {
  t: typeof factoryPayrollText;
  fmt: ReturnType<typeof useDisplayUsdFormatter>;
  amountDue: AmountDueRecord;
  bulkAmounts: Record<number, string>;
  bulkSelected: Set<number>;
  setBulkAmounts: Dispatch<SetStateAction<Record<number, string>>>;
  setBulkSelected: Dispatch<SetStateAction<Set<number>>>;
}

type BulkWorker = NonNullable<AdvancesModel["workers"]>[number];

export function toggleWorker(setBulkSelected: Dispatch<SetStateAction<Set<number>>>, id: number) {
  setBulkSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
}

function BulkAmountInput({
  w,
  bulkAmounts,
  setBulkAmounts,
  setBulkSelected,
}: { w: BulkWorker } & Pick<BulkColumnsContext, "bulkAmounts" | "setBulkAmounts" | "setBulkSelected">) {
  return (
    <NumericInput
      min="0"
      step="0.01"
      placeholder="0.00"
      className="h-8 text-sm"
      aria-label={factoryPayrollText("factory-payroll.amount2", { fullName: String(w.fullName) })}
      value={bulkAmounts[w.id] || ""}
      onChange={(e) => {
        const val = e.target.value;
        setBulkAmounts((prev) => ({ ...prev, [w.id]: val }));
        if (val && parseFloat(val) > 0) {
          setBulkSelected((prev) => {
            const n = new Set(prev);
            n.add(w.id);
            return n;
          });
        }
      }}
      data-testid={`input-bulk-amount-${w.id}`}
    />
  );
}

/** The tick box, the amount due and the amount field work on their own, without the row's click. */
const ownClick = () => ({ onClick: (e: MouseEvent) => e.stopPropagation() });

export function workerColumns({
  t,
  fmt,
  amountDue,
  bulkAmounts,
  bulkSelected,
  setBulkAmounts,
  setBulkSelected,
}: BulkColumnsContext): DataTableColumn<BulkWorker>[] {
  return [
    {
      id: "select",
      header: "",
      label: t("factory-payroll.select"),
      width: "2.5rem",
      phone: "actions",
      cellProps: ownClick,
      cell: (w) => (
        <Checkbox
          checked={bulkSelected.has(w.id)}
          onCheckedChange={() => toggleWorker(setBulkSelected, w.id)}
          aria-label={w.fullName}
          data-testid={`checkbox-bulk-worker-${w.id}`}
        />
      ),
    },
    {
      id: "worker",
      header: t("factory-payroll.worker"),
      phone: "title",
      className: "font-medium",
      cell: (w) => w.fullName,
    },
    {
      id: "netDue",
      header: t("factory-payroll.netDue"),
      width: "9rem",
      numeric: true,
      className: "font-mono text-sm",
      cellProps: ownClick,
      cell: (w) => <AdvanceDue due={amountDue[w.id]} w={w} fmt={fmt} />,
    },
    {
      id: "amount",
      header: t("factory-payroll.amount3"),
      width: "10rem",
      cellProps: ownClick,
      cell: (w) => <BulkAmountInput {...{ w, bulkAmounts, setBulkAmounts, setBulkSelected }} />,
    },
  ];
}
