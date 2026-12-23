// Extracted from ./FactoryEmployeePayrollTab.tsx
import { DollarSign, Loader2, Minus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type { useFactoryEmployeePayrollTabState } from "./useFactoryEmployeePayrollTabState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { voidAsync } from "@/lib/voidAsync";

export function FactoryEmployeePayrollTabDialog({
  amounts,
  deductions,
  employees,
  endDate,
  loadPreview,
  payDate,
  payEffectiveDate,
  payNotes,
  payrollMutation,
  payrollOpen,
  previewLoading,
  previewRows,
  setAmounts,
  setDeductions,
  setEndDate,
  setPayDate,
  setPayEffectiveDate,
  setPayNotes,
  setPayrollOpen,
  setStartDate,
  startDate,
  totalNet,
}: Pick<
  ReturnType<typeof useFactoryEmployeePayrollTabState>,
  | "amounts"
  | "deductions"
  | "employees"
  | "endDate"
  | "loadPreview"
  | "payDate"
  | "payEffectiveDate"
  | "payNotes"
  | "payrollMutation"
  | "payrollOpen"
  | "previewLoading"
  | "previewRows"
  | "setAmounts"
  | "setDeductions"
  | "setEndDate"
  | "setPayDate"
  | "setPayEffectiveDate"
  | "setPayNotes"
  | "setPayrollOpen"
  | "setStartDate"
  | "startDate"
  | "totalNet"
>) {
  const fmt = useDisplayUsdFormatter();
  return (
    <Dialog open={payrollOpen} onOpenChange={setPayrollOpen}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Run Employee Payroll</DialogTitle>
          <DialogDescription>
            Salary is auto-calculated from attendance. You can edit any values before paying.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-3 items-end">
            <div>
              <Label htmlFor="input-payroll-start">Period Start</Label>
              <Input
                id="input-payroll-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                data-testid="input-payroll-start"
              />
            </div>
            <div>
              <Label htmlFor="input-payroll-end">Period End</Label>
              <Input
                id="input-payroll-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                data-testid="input-payroll-end"
              />
            </div>
            <div>
              <Label htmlFor="input-payroll-date">Payment Date</Label>
              <Input
                id="input-payroll-date"
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                data-testid="input-payroll-date"
              />
            </div>
            <Button
              variant="outline"
              onClick={voidAsync(loadPreview)}
              disabled={previewLoading}
              data-testid="button-recalculate-payroll"
              title="Recalculate salaries for selected period"
            >
              {previewLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="input-payroll-effective-date">
                Effective Date <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="input-payroll-effective-date"
                type="date"
                value={payEffectiveDate}
                onChange={(e) => setPayEffectiveDate(e.target.value)}
                data-testid="input-payroll-effective-date"
              />
            </div>
            <div>
              <Label htmlFor="input-payroll-notes">Notes</Label>
              <Input
                id="input-payroll-notes"
                placeholder="e.g. March 2026..."
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                data-testid="input-payroll-notes"
              />
            </div>
          </div>

          <p className="text-xs text-muted-foreground">USD input</p>
          {/* Column headers */}
          <PayrollLinesHeader />

          <div className="rounded-md border divide-y">
            {employees.map((emp) => (
              <EmployeePayrollPreviewRow
                key={emp.id}
                {...{ emp, previewRows, amounts, deductions, setAmounts, setDeductions }}
              />
            ))}
          </div>

          <div className="flex justify-between text-sm font-medium pt-1 border-t">
            <span>Total Net Payroll</span>
            <span className="font-mono">{fmt(totalNet)}</span>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setPayrollOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => payrollMutation.mutate()}
            disabled={payrollMutation.isPending || totalNet === 0}
            data-testid="button-confirm-payroll"
          >
            {payrollMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin me-2" />
            ) : (
              <DollarSign className="h-4 w-4 me-2" />
            )}
            Pay {fmt(totalNet)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PayrollLinesHeader() {
  return (
    <div className="grid grid-cols-[1fr_80px_80px_80px_24px_80px_80px] gap-x-2 items-center px-3 pb-1 text-xs text-muted-foreground font-medium border-b">
      <span>Employee</span>
      <span className="text-end">Days</span>
      <span className="text-end">Salary</span>
      <span className="text-end">Advance</span>
      <span />
      <span className="text-end">Deduct</span>
      <span className="text-end">Net</span>
    </div>
  );
}

function EmployeePayrollPreviewRow({
  emp,
  previewRows,
  amounts,
  deductions,
  setAmounts,
  setDeductions,
}: Pick<
  ReturnType<typeof useFactoryEmployeePayrollTabState>,
  "previewRows" | "amounts" | "deductions" | "setAmounts" | "setDeductions"
> & { emp: ReturnType<typeof useFactoryEmployeePayrollTabState>["employees"][number] }) {
  const fmt = useDisplayUsdFormatter();
  const p = previewRows[emp.id];
  const sal = parseFloat(amounts[emp.id] || "0") || 0;
  const ded = parseFloat(deductions[emp.id] || "0") || 0;
  const net = Math.max(0, sal - ded);
  return (
    <div className="grid grid-cols-[1fr_80px_80px_80px_24px_80px_80px] gap-x-2 items-center px-3 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium truncate">
          {emp.firstName} {emp.lastName}
        </p>
        <p className="text-xs text-muted-foreground">{emp.code || emp.department || ""}</p>
      </div>
      <div className="text-end text-xs text-muted-foreground">
        {p ? (
          <span title={`Effective: ${p.presentDays}, Half: ${p.halfDays}, Absent: ${p.absentDays}`}>
            {`${p.presentDays}/${p.daysInMonth}`}
          </span>
        ) : (
          <span className="text-muted-foreground">-</span>
        )}
      </div>
      <NumericInput
        className="w-20 text-end text-sm"
        placeholder="0.00"
        value={amounts[emp.id] || ""}
        onChange={(e) => setAmounts((a) => ({ ...a, [emp.id]: e.target.value }))}
        data-testid={`input-payroll-amount-${emp.id}`}
      />
      <div className="text-end text-xs text-muted-foreground">
        {p && parseFloat(p.outstandingAdvance) > 0 ? (
          <span className="text-warning-soft-foreground">{fmt(p.outstandingAdvance)}</span>
        ) : (
          <span>-</span>
        )}
      </div>
      <Minus className="h-3.5 w-3.5 text-muted-foreground shrink-0 mx-auto" />
      <NumericInput
        className="w-20 text-end text-sm"
        placeholder="0.00"
        min="0"
        value={deductions[emp.id] || ""}
        onChange={(e) => setDeductions((d) => ({ ...d, [emp.id]: e.target.value }))}
        data-testid={`input-payroll-deduction-${emp.id}`}
      />
      <div className={`text-end font-mono text-sm font-semibold ${ded > 0 ? "text-warning-soft-foreground" : ""}`}>
        {fmt(net)}
      </div>
    </div>
  );
}
