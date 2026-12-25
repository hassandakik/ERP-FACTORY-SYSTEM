// Extracted from ./BulkDialogs.tsx
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NumericInput } from "@/components/ui/numeric-input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChevronRight } from "lucide-react";
import { LabelledInput } from "@/components/ui/labelled-input";
import type { BulkDialogsProps } from "./BulkDialogsTypes";
import type { BulkBonusController } from "./useBulkBonus";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import { BulkBonusAutoCalculator } from "./BulkBonusAutoCalculator";
import { BulkBonusReviewStep } from "./BulkBonusReviewStep";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export function BulkBonusDialog({
  bonus,
  formatAmount,
  locations,
  allCompanyLocations,
  employeeStaff,
}: {
  bonus: BulkBonusController;
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
} & Pick<BulkDialogsProps, "locations" | "allCompanyLocations" | "employeeStaff">) {
  const { t } = useModuleTranslation(payrollCatalog);
  const {
    bulkBonusDialogOpen,
    setBulkBonusStep,
    setBulkBonusDialogOpen,
    bulkBonusStep,
    bulkBonusDate,
    setBulkBonusDate,
    bulkBonusNotes,
    setBulkBonusNotes,
    pendingBonuses,
    bulkBonusBreakdowns,
    bulkBonusAmounts,
    setBulkBonusAmounts,
  } = bonus;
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
          <DialogTitle>{t("payroll.bulkBonusDeposit")}</DialogTitle>
          <DialogDescription>
            {bulkBonusStep === "edit" ? t("payroll.enterBonusAmounts") : t("payroll.reviewBonusesBelow")}
          </DialogDescription>
        </DialogHeader>

        {bulkBonusStep === "edit" ? (
          <div className="space-y-4 flex-1 overflow-hidden flex flex-col">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <LabelledInput
                label={t("payroll.bonusDate")}
                type="date"
                value={bulkBonusDate}
                onChange={(e) => setBulkBonusDate(e.target.value)}
                data-testid="input-bulk-bonus-date"
              />
              <LabelledInput
                label={t("payroll.notesOptionalLabel")}
                placeholder={t("payroll.eGQ42025")}
                value={bulkBonusNotes}
                onChange={(e) => setBulkBonusNotes(e.target.value)}
                data-testid="input-bulk-bonus-notes"
              />
            </div>

            <BulkBonusAutoCalculator
              auto={bonus.auto}
              locations={locations}
              allCompanyLocations={allCompanyLocations}
            />

            <div className="border rounded-md flex-1 overflow-hidden">
              <div className="max-h-[400px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
                <Table mobileLayout="cards">
                  <EmployeeLabelTableHeader />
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
                                  {t("payroll.calculated")}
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
                          <TableCell className="text-end">
                            <NumericInput
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              className="text-end font-mono w-32 ms-auto"
                              value={bulkBonusAmounts[emp.id] || ""}
                              onChange={(e) => setBulkBonusAmounts((prev) => ({ ...prev, [emp.id]: e.target.value }))}
                              aria-label={t("payroll.bonusAmountFor", {
                                firstName: String(emp.firstName),
                                lastName: String(emp.lastName),
                              })}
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
                <span className="text-muted-foreground">{t("payroll.total")} </span>
                <span className="font-semibold font-mono">
                  {formatAmount(Object.values(bulkBonusAmounts).reduce((sum, amt) => sum + (parseFloat(amt) || 0), 0))}
                </span>
                <span className="text-muted-foreground ms-2">
                  ({Object.values(bulkBonusAmounts).filter((amt) => parseFloat(amt) > 0).length}{" "}
                  {t("payroll.employees")}
                </span>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => setBulkBonusDialogOpen(false)}
                  data-testid="button-cancel-bulk-bonus"
                >
                  {t("payroll.cancel")}
                </Button>
                <Button
                  onClick={() => setBulkBonusStep("preview")}
                  disabled={Object.values(bulkBonusAmounts).filter((amt) => parseFloat(amt) > 0).length === 0}
                  data-testid="button-preview-bulk-bonus"
                >
                  {t("payroll.preview")} <ChevronRight className="h-4 w-4 ms-1 rtl:-scale-x-100" />
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <BulkBonusReviewStep bonus={bonus} employeeStaff={employeeStaff} formatAmount={formatAmount} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EmployeeLabelTableHeader() {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <TableHeader className="sticky top-0 bg-background">
      <TableRow>
        <TableHead>{t("payroll.employeeLabel")}</TableHead>
        <TableHead className="text-end w-40">{t("payroll.bonusAmount")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
