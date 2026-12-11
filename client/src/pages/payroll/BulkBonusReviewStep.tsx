// Extracted from ./BulkBonusDialog.tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";
import type { BulkDialogsProps } from "./BulkDialogsTypes";
import type { BulkBonusController } from "./useBulkBonus";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";

export function BulkBonusReviewStep({
  bonus,
  employeeStaff,
  formatAmount,
}: {
  bonus: BulkBonusController;
  employeeStaff: BulkDialogsProps["employeeStaff"];
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
}) {
  const {
    bulkBonusAmounts,
    pendingBonuses,
    bulkBonusNotes,
    bulkBonusDate,
    setBulkBonusStep,
    handlePrintBulkBonus,
    bulkBonusMutation,
  } = bonus;
  return (
    <div className="space-y-4 flex-1 overflow-hidden flex flex-col">
      <div className="border rounded-md flex-1 overflow-hidden">
        <div className="max-h-[420px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
          <Table mobileLayout="cards">
            <TableHeader className="sticky top-0 bg-background">
              <TableRow>
                <TableHead>Employee</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-end">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {employeeStaff
                .filter((emp) => parseFloat(bulkBonusAmounts[emp.id] || "0") > 0)
                .map((emp) => {
                  const pending = pendingBonuses[emp.id];
                  return (
                    <TableRow key={emp.id}>
                      <TableCell className="font-medium">
                        {emp.firstName} {emp.lastName}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">
                        {pending?.description || bulkBonusNotes || "Bonus"}
                      </TableCell>
                      <TableCell className="text-end font-mono font-semibold">
                        {formatAmount(parseFloat(bulkBonusAmounts[emp.id] || "0"))}
                      </TableCell>
                    </TableRow>
                  );
                })}
            </TableBody>
          </Table>
        </div>
      </div>

      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t">
        <div className="text-sm">
          <span className="text-muted-foreground">Total: </span>
          <span className="font-semibold font-mono">
            {formatAmount(Object.values(bulkBonusAmounts).reduce((sum, amt) => sum + (parseFloat(amt) || 0), 0))}
          </span>
          <span className="text-muted-foreground ms-2">
            ({Object.values(bulkBonusAmounts).filter((amt) => parseFloat(amt) > 0).length} employees)
          </span>
          {bulkBonusDate && <span className="text-muted-foreground ms-2">· {bulkBonusDate}</span>}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setBulkBonusStep("edit")} data-testid="button-back-bulk-bonus">
            Back
          </Button>
          <Button variant="outline" onClick={handlePrintBulkBonus} data-testid="button-print-bulk-bonus">
            <Printer className="h-4 w-4 me-2" />
            Print
          </Button>
          <Button
            onClick={() => bulkBonusMutation.mutate()}
            disabled={bulkBonusMutation.isPending}
            data-testid="button-confirm-bulk-bonus"
          >
            {bulkBonusMutation.isPending ? "Processing..." : "Confirm & Deposit"}
          </Button>
        </div>
      </div>
    </div>
  );
}
