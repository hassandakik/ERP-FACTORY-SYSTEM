// Extracted from ./BulkBonusDialog.tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";
import type { BulkDialogsProps } from "./BulkDialogs";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { UseMutationResult } from "@tanstack/react-query";

export function BulkBonusReviewStep({
  employeeStaff,
  bulkBonusAmounts,
  pendingBonuses,
  bulkBonusNotes,
  formatAmount,
  bulkBonusDate,
  setBulkBonusStep,
  handlePrintBulkBonus,
  bulkBonusMutation,
}: {
  employeeStaff: {
    formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
    bulkBonusDialogOpen: BulkDialogsProps["bulkBonusDialogOpen"];
    setBulkBonusStep: BulkDialogsProps["setBulkBonusStep"];
    setBulkBonusDialogOpen: BulkDialogsProps["setBulkBonusDialogOpen"];
    bulkBonusStep: BulkDialogsProps["bulkBonusStep"];
    bulkBonusDate: BulkDialogsProps["bulkBonusDate"];
    setBulkBonusDate: BulkDialogsProps["setBulkBonusDate"];
    bulkBonusNotes: BulkDialogsProps["bulkBonusNotes"];
    setBulkBonusNotes: BulkDialogsProps["setBulkBonusNotes"];
    bulkBonusAutoMonth: BulkDialogsProps["bulkBonusAutoMonth"];
    setBulkBonusAutoMonth: BulkDialogsProps["setBulkBonusAutoMonth"];
    bulkBonusAutoStart: BulkDialogsProps["bulkBonusAutoStart"];
    setBulkBonusAutoStart: BulkDialogsProps["setBulkBonusAutoStart"];
    bulkBonusAutoEnd: BulkDialogsProps["bulkBonusAutoEnd"];
    setBulkBonusAutoEnd: BulkDialogsProps["setBulkBonusAutoEnd"];
    autoCalculateBonuses: BulkDialogsProps["autoCalculateBonuses"];
    bulkBonusAutoLoading: BulkDialogsProps["bulkBonusAutoLoading"];
    bulkBonusAutoPctLocationId: BulkDialogsProps["bulkBonusAutoPctLocationId"];
    setBulkBonusAutoPctLocationId: BulkDialogsProps["setBulkBonusAutoPctLocationId"];
    locations: BulkDialogsProps["locations"];
    allCompanyLocations: BulkDialogsProps["allCompanyLocations"];
    employeeStaff: BulkDialogsProps["employeeStaff"];
    pendingBonuses: BulkDialogsProps["pendingBonuses"];
    bulkBonusBreakdowns: BulkDialogsProps["bulkBonusBreakdowns"];
    bulkBonusAmounts: BulkDialogsProps["bulkBonusAmounts"];
    setBulkBonusAmounts: BulkDialogsProps["setBulkBonusAmounts"];
    handlePrintBulkBonus: BulkDialogsProps["handlePrintBulkBonus"];
    bulkBonusMutation: BulkDialogsProps["bulkBonusMutation"];
  }["employeeStaff"];
  bulkBonusAmounts: Record<number, string>;
  pendingBonuses: Record<number, { amount: number; description: string; employeeName: string }>;
  bulkBonusNotes: string;
  formatAmount: {
    formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
    bulkBonusDialogOpen: BulkDialogsProps["bulkBonusDialogOpen"];
    setBulkBonusStep: BulkDialogsProps["setBulkBonusStep"];
    setBulkBonusDialogOpen: BulkDialogsProps["setBulkBonusDialogOpen"];
    bulkBonusStep: BulkDialogsProps["bulkBonusStep"];
    bulkBonusDate: BulkDialogsProps["bulkBonusDate"];
    setBulkBonusDate: BulkDialogsProps["setBulkBonusDate"];
    bulkBonusNotes: BulkDialogsProps["bulkBonusNotes"];
    setBulkBonusNotes: BulkDialogsProps["setBulkBonusNotes"];
    bulkBonusAutoMonth: BulkDialogsProps["bulkBonusAutoMonth"];
    setBulkBonusAutoMonth: BulkDialogsProps["setBulkBonusAutoMonth"];
    bulkBonusAutoStart: BulkDialogsProps["bulkBonusAutoStart"];
    setBulkBonusAutoStart: BulkDialogsProps["setBulkBonusAutoStart"];
    bulkBonusAutoEnd: BulkDialogsProps["bulkBonusAutoEnd"];
    setBulkBonusAutoEnd: BulkDialogsProps["setBulkBonusAutoEnd"];
    autoCalculateBonuses: BulkDialogsProps["autoCalculateBonuses"];
    bulkBonusAutoLoading: BulkDialogsProps["bulkBonusAutoLoading"];
    bulkBonusAutoPctLocationId: BulkDialogsProps["bulkBonusAutoPctLocationId"];
    setBulkBonusAutoPctLocationId: BulkDialogsProps["setBulkBonusAutoPctLocationId"];
    locations: BulkDialogsProps["locations"];
    allCompanyLocations: BulkDialogsProps["allCompanyLocations"];
    employeeStaff: BulkDialogsProps["employeeStaff"];
    pendingBonuses: BulkDialogsProps["pendingBonuses"];
    bulkBonusBreakdowns: BulkDialogsProps["bulkBonusBreakdowns"];
    bulkBonusAmounts: BulkDialogsProps["bulkBonusAmounts"];
    setBulkBonusAmounts: BulkDialogsProps["setBulkBonusAmounts"];
    handlePrintBulkBonus: BulkDialogsProps["handlePrintBulkBonus"];
    bulkBonusMutation: BulkDialogsProps["bulkBonusMutation"];
  }["formatAmount"];
  bulkBonusDate: string;
  setBulkBonusStep: (v: "edit" | "preview") => void;
  handlePrintBulkBonus: () => void;
  bulkBonusMutation: UseMutationResult<Response, unknown, void, unknown>;
}) {
  return (
    <div className="space-y-4 flex-1 overflow-hidden flex flex-col">
      <div className="border rounded-md flex-1 overflow-hidden">
        <div className="max-h-[420px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
          <Table mobileLayout="cards">
            <TableHeader className="sticky top-0 bg-background">
              <TableRow>
                <TableHead>Employee</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">Amount</TableHead>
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
                      <TableCell className="text-right font-mono font-semibold">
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
          <span className="text-muted-foreground ml-2">
            ({Object.values(bulkBonusAmounts).filter((amt) => parseFloat(amt) > 0).length} employees)
          </span>
          {bulkBonusDate && <span className="text-muted-foreground ml-2">· {bulkBonusDate}</span>}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setBulkBonusStep("edit")} data-testid="button-back-bulk-bonus">
            Back
          </Button>
          <Button variant="outline" onClick={handlePrintBulkBonus} data-testid="button-print-bulk-bonus">
            <Printer className="h-4 w-4 mr-2" />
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
