// Extracted from ./BulkDialogs.tsx
import type { PayrollEmployee, PendingBonusMap } from "./payrollContracts";
import type { Dispatch, SetStateAction } from "react";
import { DataTable } from "@/components/ui/data-table";
import { NumericInput } from "@/components/ui/numeric-input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChevronRight, Printer } from "lucide-react";
import { LabelledInput } from "@/components/ui/labelled-input";
import type { BulkDialogsProps } from "./BulkDialogsTypes";
import type { BulkBonusController } from "./useBulkBonus";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import { BulkBonusAutoCalculator } from "./BulkBonusAutoCalculator";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { BulkBonusReviewStep } from "./BulkBonusReviewStep";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

/** One bonus amount per employee, with the calculation it came from. */
function BulkBonusAmounts({
  pendingBonuses,
  bulkBonusBreakdowns,
  bulkBonusAmounts,
  setBulkBonusAmounts,
  employeeStaff,
}: {
  pendingBonuses: PendingBonusMap;
  bulkBonusBreakdowns: Record<number, string[]>;
  bulkBonusAmounts: Record<number, string>;
  setBulkBonusAmounts: Dispatch<SetStateAction<Record<number, string>>>;
  employeeStaff: PayrollEmployee[];
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <DataTable
      columns={[
        {
          id: "employee",
          header: t("payroll.employeeLabel"),
          cell: (emp) => (
            <>
              <div className="flex items-center gap-2">
                <span>
                  {emp.firstName} {emp.lastName}
                </span>
                {!!pendingBonuses[emp.id] && (
                  <Badge variant="secondary" className="text-xs">
                    {t("payroll.calculated")}
                  </Badge>
                )}
              </div>
              {(bulkBonusBreakdowns[emp.id]?.length ?? 0) > 0 && (
                <div className="mt-1 space-y-0.5">
                  {bulkBonusBreakdowns[emp.id].map((line, i) => (
                    <p key={i} className="text-xs text-muted-foreground font-mono">
                      {line}
                    </p>
                  ))}
                </div>
              )}
            </>
          ),
        },
        {
          id: "amount",
          header: t("payroll.bonusAmount"),
          align: "end",
          width: "10rem",
          cell: (emp) => (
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
          ),
        },
      ]}
      rows={employeeStaff}
      rowKey={(emp) => emp.id}
    />
  );
}

/** Go back to the amounts, or print the list before posting it. */
function BulkBonusReviewActions({ bonus }: { bonus: BulkBonusController }) {
  const { t } = useModuleTranslation(payrollCatalog);
  const busy = bonus.bulkBonusMutation.isPending;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => bonus.setBulkBonusStep("edit")}
        disabled={busy}
        data-testid="button-back-bulk-bonus"
      >
        {t("payroll.back")}
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={bonus.handlePrintBulkBonus}
        data-testid="button-print-bulk-bonus"
      >
        <Printer className="h-4 w-4 me-2" />
        {t("payroll.print")}
      </Button>
    </>
  );
}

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
    bulkBonusForm,
    bulkBonusMutation,
    bulkBonusDate,
    setBulkBonusDate,
    bulkBonusNotes,
    setBulkBonusNotes,
    pendingBonuses,
    bulkBonusBreakdowns,
    bulkBonusAmounts,
    setBulkBonusAmounts,
  } = bonus;
  const reviewing = bulkBonusStep === "preview";
  return (
    <FormDialog
      open={bulkBonusDialogOpen}
      onOpenChange={(open) => {
        if (!open) {
          setBulkBonusStep("edit");
        }
        setBulkBonusDialogOpen(open);
      }}
      title={t("payroll.bulkBonusDeposit")}
      contentTestId="dialog-bulk-bonus"
      form={bulkBonusForm}
      resetValues={() => bulkBonusForm.getValues()}
      contentClassName="max-w-4xl w-[95vw] max-h-[85vh] overflow-y-auto"
      description={reviewing ? t("payroll.reviewBonusesBelow") : t("payroll.enterBonusAmounts")}
      onSubmit={() => (reviewing ? bulkBonusMutation.mutateAsync() : setBulkBonusStep("preview"))}
      otherErrors="caller"
      submitKey="none"
      pending={bulkBonusMutation.isPending}
      submit={{
        disabled: !reviewing && Object.values(bulkBonusAmounts).filter((amt) => parseFloat(amt) > 0).length === 0,
        label: reviewing ? (
          t("payroll.confirmDeposit")
        ) : (
          <>
            {t("payroll.preview")} <ChevronRight className="h-4 w-4 ms-1 rtl:-scale-x-100" />
          </>
        ),
        pendingLabel: t("payroll.processing"),
        testId: reviewing ? "button-confirm-bulk-bonus" : "button-preview-bulk-bonus",
      }}
      cancel={{ label: t("payroll.cancel"), hidden: reviewing, testId: "button-cancel-bulk-bonus" }}
      extraActions={reviewing ? <BulkBonusReviewActions bonus={bonus} /> : null}
    >
      {!reviewing ? (
        <div className="space-y-4">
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

          <BulkBonusAutoCalculator auto={bonus.auto} locations={locations} allCompanyLocations={allCompanyLocations} />

          <div className="border rounded-md overflow-hidden">
            <div className="max-h-[400px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
              <BulkBonusAmounts
                pendingBonuses={pendingBonuses}
                bulkBonusBreakdowns={bulkBonusBreakdowns}
                bulkBonusAmounts={bulkBonusAmounts}
                setBulkBonusAmounts={setBulkBonusAmounts}
                employeeStaff={employeeStaff}
              />
            </div>
          </div>

          <div className="pt-2 border-t">
            <div className="text-sm">
              <span className="text-muted-foreground">{t("payroll.total")} </span>
              <span className="font-semibold font-mono">
                {formatAmount(Object.values(bulkBonusAmounts).reduce((sum, amt) => sum + (parseFloat(amt) || 0), 0))}
              </span>
              <span className="text-muted-foreground ms-2">
                {t("payroll.employeeCount", {
                  count: Object.values(bulkBonusAmounts).filter((amt) => parseFloat(amt) > 0).length,
                })}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <BulkBonusReviewStep bonus={bonus} employeeStaff={employeeStaff} formatAmount={formatAmount} />
      )}
    </FormDialog>
  );
}
