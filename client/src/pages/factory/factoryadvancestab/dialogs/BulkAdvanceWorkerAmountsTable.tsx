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
  fmtDue: (n: number) => string;
  fmtDate: (s: string) => string;
  bulkAmounts: Record<number, string>;
  setBulkAmounts: Dispatch<SetStateAction<Record<number, string>>>;
}) {
  const fmt = useDisplayUsdFormatter();
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label>Workers & Amounts</Label>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setBulkSelected(new Set((workers || []).map((w) => w.id)))}
            data-testid="button-bulk-select-all"
          >
            Select All
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setBulkSelected(new Set())}
            data-testid="button-bulk-deselect-all"
          >
            Clear
          </Button>
        </div>
      </div>
      <div className="border rounded-md overflow-x-auto">
        <Table mobileLayout="cards">
          <TableHeader className="sticky top-0 z-30 bg-background">
            <TableRow>
              <TableHead className="w-10"></TableHead>
              <TableHead>Worker</TableHead>
              <TableHead className="w-36 text-end">Net Due</TableHead>
              <TableHead className="w-40">Amount ($)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(workers || []).length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground py-6">
                  No workers found
                </TableCell>
              </TableRow>
            ) : (
              (workers || []).map((w) => {
                const selected = bulkSelected.has(w.id);
                const due = amountDue[w.id];
                function renderAdvanceDueCell() {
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
                              {due.net !== 0 ? fmt(due.net) : "Paid up"}
                              <Info className="h-3 w-3 opacity-50 shrink-0" />
                            </button>
                          </PopoverTrigger>
                          <PopoverContent className="w-64 p-3 text-sm" align="end" side="left">
                            <p className="font-semibold text-foreground mb-1">Due Today</p>
                            <p className="text-[11px] text-muted-foreground mb-3 leading-relaxed">
                              Period: {fmtDate(due.periodStart)} → {fmtDate(due.periodEnd)}
                              {due.lastPaidThrough && (
                                <span className="block">Last paid through {fmtDate(due.lastPaidThrough)}</span>
                              )}
                            </p>
                            <div className="space-y-1.5">
                              <div className="flex justify-between">
                                <span className="text-muted-foreground">Base salary</span>
                                <span className="font-mono">{fmt(due.base)}</span>
                              </div>
                              {due.transport > 0 && (
                                <div className="flex justify-between">
                                  <span className="text-muted-foreground">Transport</span>
                                  <span className="font-mono">+{fmt(due.transport)}</span>
                                </div>
                              )}
                              {due.attendanceRecorded && (
                                <div className="flex justify-between text-xs text-muted-foreground">
                                  <span>Paid days / absent days</span>
                                  <span className="font-mono">
                                    {due.presentDays} / {due.absenceDays}
                                  </span>
                                </div>
                              )}
                              {due.pendingDeductions > 0 && (
                                <div className="flex justify-between text-destructive-soft-foreground">
                                  <span>Other deductions</span>
                                  <span className="font-mono">−{fmt(due.pendingDeductions)}</span>
                                </div>
                              )}
                              {due.advanceDeducted > 0 && (
                                <div className="flex justify-between text-warning-soft-foreground">
                                  <span>Advance deducted</span>
                                  <span className="font-mono">−{fmt(due.advanceDeducted)}</span>
                                </div>
                              )}
                              <div className="flex justify-between border-t pt-1.5 font-semibold">
                                <span>Net due</span>
                                <span
                                  className={`font-mono ${
                                    due.net > 0 ? "text-success-soft-foreground" : "text-muted-foreground"
                                  }`}
                                >
                                  {fmt(due.net)}
                                </span>
                              </div>
                            </div>
                            <p className="text-[11px] text-muted-foreground/50 mt-2 leading-relaxed">
                              {due.attendanceRecorded
                                ? "Payroll attendance and deductions"
                                : "Payroll default calculation (no attendance records)"}
                            </p>
                          </PopoverContent>
                        </Popover>
                      )}
                    </TableCell>
                  );
                }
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
                        data-testid={`checkbox-bulk-worker-${w.id}`}
                      />
                    </TableCell>
                    <TableCell className="font-medium">{w.fullName}</TableCell>
                    {renderAdvanceDueCell()}
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <NumericInput
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="h-8 text-sm"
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
        </Table>
      </div>
      {bulkSelected.size > 0 && (
        <p className="text-xs text-muted-foreground text-end">
          {Array.from(bulkSelected).filter((wid) => parseFloat(bulkAmounts[wid] || "0") > 0).length} worker(s) with
          valid amounts
          {" — "}Total:{" "}
          {fmt(Array.from(bulkSelected).reduce((s: number, wid) => s + parseFloat(bulkAmounts[wid] || "0"), 0))}
        </p>
      )}
    </div>
  );
}
