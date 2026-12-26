// Extracted from ./BulkAdvanceDialog.tsx
import { Info } from "lucide-react";
import type { useAdvancesModel } from "../advances/useAdvancesModel";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText, FactoryPayrollMessage } from "@/i18n/catalog/factory-payroll";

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

export function BulkAdvanceWorkerAmountsTable({
  setBulkSelected,
  workers,
  bulkSelected,
  amountDue,
  fmtDate,
  bulkAmounts,
  setBulkAmounts,
}: {
  setBulkSelected: Dispatch<SetStateAction<Set<number>>>;
  workers: {
    bulkAmounts: AdvancesModel["bulkAmounts"];
    bulkForm: AdvancesModel["bulkForm"];
    bulkMutation: AdvancesModel["bulkMutation"];
    bulkOpen: AdvancesModel["bulkOpen"];
    bulkSelected: AdvancesModel["bulkSelected"];
    cashAccounts: AdvancesModel["cashAccounts"];
    setBulkAmounts: AdvancesModel["setBulkAmounts"];
    setBulkForm: AdvancesModel["setBulkForm"];
    setBulkOpen: AdvancesModel["setBulkOpen"];
    setBulkSelected: AdvancesModel["setBulkSelected"];
    workers: AdvancesModel["workers"];
  }["workers"];
  bulkSelected: Set<number>;
  amountDue: AmountDueRecord;
  fmtDate: (s: string) => string;
  bulkAmounts: Record<number, string>;
  setBulkAmounts: Dispatch<SetStateAction<Record<number, string>>>;
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const fmt = useDisplayUsdFormatter();
  return (
    <div className="space-y-2">
      <WorkersAmountsSection setBulkSelected={setBulkSelected} workers={workers} />
      <div className="border rounded-md overflow-x-auto">
        <Table mobileLayout="cards">
          <WorkerAmountsHeader />
          <NoWorkersFoundSection
            workers={workers}
            bulkSelected={bulkSelected}
            amountDue={amountDue}
            setBulkSelected={setBulkSelected}
            fmt={fmt}
            fmtDate={fmtDate}
            bulkAmounts={bulkAmounts}
            setBulkAmounts={setBulkAmounts}
          />
        </Table>
      </div>
      {bulkSelected.size > 0 && (
        <p className="text-xs text-muted-foreground text-end">
          {Array.from(bulkSelected).filter((wid) => parseFloat(bulkAmounts[wid] || "0") > 0).length}{" "}
          {t("factory-payroll.workerSWithValid")}{" "}
          {fmt(Array.from(bulkSelected).reduce((s: number, wid) => s + parseFloat(bulkAmounts[wid] || "0"), 0))}
        </p>
      )}
    </div>
  );
}

function WorkerAmountsHeader() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead className="w-10">
          <span className="sr-only">{t("factory-payroll.select")}</span>
        </TableHead>
        <TableHead>{t("factory-payroll.worker")}</TableHead>
        <TableHead className="w-36 text-end">{t("factory-payroll.netDue")}</TableHead>
        <TableHead className="w-40">{t("factory-payroll.amount3")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function renderAdvanceDueCell({
  due,
  w,
  fmt,
  fmtDate,
}: Pick<Parameters<typeof BulkAdvanceWorkerAmountsTable>[0], "fmtDate"> & {
  due: AmountDueRecord[number];
  w: NonNullable<Parameters<typeof BulkAdvanceWorkerAmountsTable>[0]["workers"]>[number];
  fmt: ReturnType<typeof useDisplayUsdFormatter>;
}) {
  return (
    <TableCell className="text-end font-mono text-sm" onClick={(e) => e.stopPropagation()}>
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
            <p className="font-semibold text-foreground mb-1">
              <FactoryPayrollMessage k="factory-payroll.dueToday" />
            </p>
            <p className="text-[11px] text-muted-foreground mb-3 leading-relaxed">
              <FactoryPayrollMessage
                k="factory-payroll.period2"
                params={{ fmtDate: fmtDate(due.periodStart), fmtDate2: fmtDate(due.periodEnd) }}
              />
              {due.lastPaidThrough && (
                <span className="block">
                  <FactoryPayrollMessage
                    k="factory-payroll.lastPaidThrough"
                    params={{ fmtDate: fmtDate(due.lastPaidThrough) }}
                  />
                </span>
              )}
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
          </PopoverContent>
        </Popover>
      )}
    </TableCell>
  );
}

function WorkersAmountsSection({
  setBulkSelected,
  workers,
}: {
  setBulkSelected: Dispatch<SetStateAction<Set<number>>>;
  workers: {
    bulkAmounts: AdvancesModel["bulkAmounts"];
    bulkForm: AdvancesModel["bulkForm"];
    bulkMutation: AdvancesModel["bulkMutation"];
    bulkOpen: AdvancesModel["bulkOpen"];
    bulkSelected: AdvancesModel["bulkSelected"];
    cashAccounts: AdvancesModel["cashAccounts"];
    setBulkAmounts: AdvancesModel["setBulkAmounts"];
    setBulkForm: AdvancesModel["setBulkForm"];
    setBulkOpen: AdvancesModel["setBulkOpen"];
    setBulkSelected: AdvancesModel["setBulkSelected"];
    workers: AdvancesModel["workers"];
  }["workers"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="flex items-center justify-between">
      <Label>{t("factory-payroll.workersAmounts")}</Label>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setBulkSelected(new Set((workers || []).map((w) => w.id)))}
          data-testid="button-bulk-select-all"
        >
          {t("factory-payroll.selectAll")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setBulkSelected(new Set())}
          data-testid="button-bulk-deselect-all"
        >
          {t("factory-payroll.clear")}
        </Button>
      </div>
    </div>
  );
}

function NoWorkersFoundSection({
  workers,
  bulkSelected,
  amountDue,
  setBulkSelected,
  fmt,
  fmtDate,
  bulkAmounts,
  setBulkAmounts,
}: {
  workers: {
    bulkAmounts: AdvancesModel["bulkAmounts"];
    bulkForm: AdvancesModel["bulkForm"];
    bulkMutation: AdvancesModel["bulkMutation"];
    bulkOpen: AdvancesModel["bulkOpen"];
    bulkSelected: AdvancesModel["bulkSelected"];
    cashAccounts: AdvancesModel["cashAccounts"];
    setBulkAmounts: AdvancesModel["setBulkAmounts"];
    setBulkForm: AdvancesModel["setBulkForm"];
    setBulkOpen: AdvancesModel["setBulkOpen"];
    setBulkSelected: AdvancesModel["setBulkSelected"];
    workers: AdvancesModel["workers"];
  }["workers"];
  bulkSelected: Set<number>;
  amountDue: AmountDueRecord;
  setBulkSelected: Dispatch<SetStateAction<Set<number>>>;
  fmt: ReturnType<typeof useDisplayUsdFormatter>;
  fmtDate: (s: string) => string;
  bulkAmounts: Record<number, string>;
  setBulkAmounts: Dispatch<SetStateAction<Record<number, string>>>;
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <TableBody>
      {(workers || []).length === 0 ? (
        <TableRow>
          <TableCell colSpan={4} className="text-center text-muted-foreground py-6">
            {t("factory-payroll.noWorkersFound")}
          </TableCell>
        </TableRow>
      ) : (
        (workers || []).map((w) => {
          const selected = bulkSelected.has(w.id);
          const due = amountDue[w.id];
          return (
            <TableRow
              key={w.id}
              className={`cursor-pointer hover-elevate ${selected ? "bg-primary/5" : ""}`}
              onClick={() =>
                setBulkSelected((prev) => {
                  const next = new Set(prev);
                  if (next.has(w.id)) next.delete(w.id);
                  else next.add(w.id);
                  return next;
                })
              }
              data-testid={`row-bulk-worker-${w.id}`}
            >
              <TableCell onClick={(e) => e.stopPropagation()}>
                <Checkbox
                  checked={selected}
                  onCheckedChange={() =>
                    setBulkSelected((prev) => {
                      const next = new Set(prev);
                      if (next.has(w.id)) next.delete(w.id);
                      else next.add(w.id);
                      return next;
                    })
                  }
                  aria-label={w.fullName}
                  data-testid={`checkbox-bulk-worker-${w.id}`}
                />
              </TableCell>
              <TableCell className="font-medium">{w.fullName}</TableCell>
              {renderAdvanceDueCell({ due, w, fmt, fmtDate })}
              <TableCell onClick={(e) => e.stopPropagation()}>
                <NumericInput
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  className="h-8 text-sm"
                  aria-label={t("factory-payroll.amount2", { fullName: String(w.fullName) })}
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
              </TableCell>
            </TableRow>
          );
        })
      )}
    </TableBody>
  );
}
