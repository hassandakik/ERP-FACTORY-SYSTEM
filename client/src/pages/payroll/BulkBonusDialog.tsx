// Extracted from ./BulkDialogs.tsx
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChevronRight } from "lucide-react";
import type { BulkDialogsProps } from "./BulkDialogs";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import { BulkBonusAutoCalculator } from "./BulkBonusAutoCalculator";
import { BulkBonusReviewStep } from "./BulkBonusReviewStep";

export function BulkBonusDialog({
  formatAmount,
  bulkBonusDialogOpen,
  setBulkBonusStep,
  setBulkBonusDialogOpen,
  bulkBonusStep,
  bulkBonusDate,
  setBulkBonusDate,
  bulkBonusNotes,
  setBulkBonusNotes,
  bulkBonusAutoMonth,
  setBulkBonusAutoMonth,
  bulkBonusAutoStart,
  setBulkBonusAutoStart,
  bulkBonusAutoEnd,
  setBulkBonusAutoEnd,
  autoCalculateBonuses,
  bulkBonusAutoLoading,
  bulkBonusAutoPctLocationId,
  setBulkBonusAutoPctLocationId,
  locations,
  allCompanyLocations,
  employeeStaff,
  pendingBonuses,
  bulkBonusBreakdowns,
  bulkBonusAmounts,
  setBulkBonusAmounts,
  handlePrintBulkBonus,
  bulkBonusMutation,
}: {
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
}) {
  return (
    <Dialog
      open={bulkBonusDialogOpen}
      onOpenChange={(open) => {
        if (!open) {
          setBulkBonusStep("edit");
        }
        setBulkBonusDialogOpen(open);
      }}
    >
      <DialogContent
        className="max-w-4xl w-[95vw] max-h-[85vh] overflow-hidden flex flex-col"
        data-testid="dialog-bulk-bonus"
      >
        <DialogHeader>
          <DialogTitle>Bulk Bonus Deposit</DialogTitle>
          <DialogDescription>
            {bulkBonusStep === "edit"
              ? "Enter bonus amounts for each employee. Leave blank or zero to skip."
              : "Review the bonuses below before confirming."}
          </DialogDescription>
        </DialogHeader>

        {bulkBonusStep === "edit" ? (
          <div className="space-y-4 flex-1 overflow-hidden flex flex-col">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Bonus Date</Label>
                <Input
                  type="date"
                  value={bulkBonusDate}
                  onChange={(e) => setBulkBonusDate(e.target.value)}
                  data-testid="input-bulk-bonus-date"
                />
              </div>
              <div className="space-y-2">
                <Label>Notes (optional)</Label>
                <Input
                  placeholder="e.g., Q4 2025 performance bonus"
                  value={bulkBonusNotes}
                  onChange={(e) => setBulkBonusNotes(e.target.value)}
                  data-testid="input-bulk-bonus-notes"
                />
              </div>
            </div>

            <BulkBonusAutoCalculator
              bulkBonusAutoMonth={bulkBonusAutoMonth}
              setBulkBonusAutoMonth={setBulkBonusAutoMonth}
              bulkBonusAutoStart={bulkBonusAutoStart}
              setBulkBonusAutoStart={setBulkBonusAutoStart}
              bulkBonusAutoEnd={bulkBonusAutoEnd}
              setBulkBonusAutoEnd={setBulkBonusAutoEnd}
              autoCalculateBonuses={autoCalculateBonuses}
              bulkBonusAutoLoading={bulkBonusAutoLoading}
              bulkBonusAutoPctLocationId={bulkBonusAutoPctLocationId}
              setBulkBonusAutoPctLocationId={setBulkBonusAutoPctLocationId}
              locations={locations}
              allCompanyLocations={allCompanyLocations}
            />

            <div className="border rounded-md flex-1 overflow-hidden">
              <div className="max-h-[400px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
                <Table mobileLayout="cards">
                  <TableHeader className="sticky top-0 bg-background">
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead className="text-right w-40">Bonus Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {employeeStaff.map((emp) => {
                      const isPending = !!pendingBonuses[emp.id];
                      const breakdown = bulkBonusBreakdowns[emp.id];
                      return (
                        <TableRow key={emp.id}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <span>
                                {emp.firstName} {emp.lastName}
                              </span>
                              {isPending && (
                                <Badge variant="secondary" className="text-xs">
                                  Calculated
                                </Badge>
                              )}
                            </div>
                            {breakdown && breakdown.length > 0 && (
                              <div className="mt-1 space-y-0.5">
                                {breakdown.map((line, i) => (
                                  <p key={i} className="text-xs text-muted-foreground font-mono">
                                    {line}
                                  </p>
                                ))}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              className="text-right font-mono w-32 ml-auto"
                              value={bulkBonusAmounts[emp.id] || ""}
                              onChange={(e) => setBulkBonusAmounts((prev) => ({ ...prev, [emp.id]: e.target.value }))}
                              data-testid={`input-bonus-${emp.id}`}
                            />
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
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => setBulkBonusDialogOpen(false)}
                  data-testid="button-cancel-bulk-bonus"
                >
                  Cancel
                </Button>
                <Button
                  onClick={() => setBulkBonusStep("preview")}
                  disabled={Object.values(bulkBonusAmounts).filter((amt) => parseFloat(amt) > 0).length === 0}
                  data-testid="button-preview-bulk-bonus"
                >
                  Preview <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <BulkBonusReviewStep
            employeeStaff={employeeStaff}
            bulkBonusAmounts={bulkBonusAmounts}
            pendingBonuses={pendingBonuses}
            bulkBonusNotes={bulkBonusNotes}
            formatAmount={formatAmount}
            bulkBonusDate={bulkBonusDate}
            setBulkBonusStep={setBulkBonusStep}
            handlePrintBulkBonus={handlePrintBulkBonus}
            bulkBonusMutation={bulkBonusMutation}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
