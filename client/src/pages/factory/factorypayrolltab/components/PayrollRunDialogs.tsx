import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type { FactoryPayrollState } from "../useFactoryPayroll";
import { PayrollPreviewDialog } from "./PayrollPreviewDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function PayrollRunDialogs({ payroll }: { payroll: FactoryPayrollState }) {
  const { t: mt } = useModuleTranslation(factoryPayrollCatalog);
  const { t, tNode } = useModuleTranslation(factoryCatalog);
  return (
    <>
      {/* Run Payroll Dialog */}
      <Dialog open={payroll.runOpen} onOpenChange={payroll.setRunOpen}>
        <DialogContent className="max-w-2xl flex flex-col max-h-[90vh]" data-testid="dialog-run-payroll">
          <DialogHeader className="shrink-0">
            <DialogTitle>{t("factory.payrollRunDialogs.runPayroll")}</DialogTitle>
            <DialogDescription>{t("factory.payrollRunDialogs.configureThePayrollPeriodAndSettings")}</DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto space-y-4 pe-1 min-h-0">
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs">{t("factory.payrollRunDialogs.periodStart")}</span>
                <PeriodStartSection payroll={payroll} />
              </label>
              <label className="block space-y-1">
                <span className="text-xs">{t("factory.payrollRunDialogs.periodEnd")}</span>
                <Input
                  type="date"
                  value={payroll.runForm.periodEnd}
                  onChange={(e) => payroll.setRunForm((f) => ({ ...f, periodEnd: e.target.value }))}
                  data-testid="input-period-end"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs">{t("factory.payrollRunDialogs.daysCountAuto")}</span>
                <NumericInput
                  placeholder={t("factory.payrollRunDialogs.autoCalculated")}
                  value={payroll.runForm.daysCount}
                  onChange={(e) => payroll.setRunForm((f) => ({ ...f, daysCount: e.target.value }))}
                  data-testid="input-days-count"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs">{t("factory.payrollRunDialogs.bonusPerWorker")}</span>
                <NumericInput
                  step="0.01"
                  value={payroll.runForm.bonusPerWorker}
                  onChange={(e) => payroll.setRunForm((f) => ({ ...f, bonusPerWorker: e.target.value }))}
                  data-testid="input-bonus"
                />
              </label>
            </div>
            <MachineAttendanceOption payroll={payroll} />
            <div className="space-y-1">
              <Label className="text-xs">{t("factory.payrollRunDialogs.cashAccountOptionalUsedAtPayment")}</Label>
              <UnifiedAccountPicker
                options={(payroll.cashAccounts ?? []).map((a) => ({ value: String(a.id), name: a.name }))}
                value={payroll.runForm.cashAccountId}
                onChange={(v) => payroll.setRunForm((f) => ({ ...f, cashAccountId: v }))}
                placeholder={t("factory.payrollRunDialogs.selectAccountOptional")}
                testId="select-cash-account"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">{t("factory.payrollRunDialogs.workers")}</Label>
              <div className="flex gap-3">
                <Button
                  variant={payroll.runForm.targetAll ? "default" : "outline"}
                  size="sm"
                  onClick={() => payroll.setRunForm((f) => ({ ...f, targetAll: true, pickedWorkerIds: [] }))}
                  data-testid="button-all-workers"
                >
                  {tNode("factory.payrollRunDialogs.allActive", { count: payroll.activeWorkers.length })}
                </Button>
                <Button
                  variant={!payroll.runForm.targetAll ? "default" : "outline"}
                  size="sm"
                  onClick={() => payroll.setRunForm((f) => ({ ...f, targetAll: false }))}
                  data-testid="button-select-workers"
                >
                  {t("factory.payrollRunDialogs.selectWorkers")}
                </Button>
              </div>
              {!payroll.runForm.targetAll && (
                <div className="max-h-40 overflow-y-auto border rounded-md p-2 space-y-1">
                  {payroll.activeWorkers.map((w) => (
                    <div key={w.id} className="flex items-center gap-2">
                      <Checkbox
                        id={`worker-${w.id}`}
                        checked={payroll.runForm.pickedWorkerIds.includes(w.id)}
                        onCheckedChange={(v) =>
                          payroll.setRunForm((f) => ({
                            ...f,
                            pickedWorkerIds: v
                              ? [...f.pickedWorkerIds, w.id]
                              : f.pickedWorkerIds.filter((id) => id !== w.id),
                          }))
                        }
                        data-testid={`checkbox-worker-${w.id}`}
                      />
                      <label htmlFor={`worker-${w.id}`} className="text-sm cursor-pointer">
                        {w.fullName} — {w.position || "—"}
                      </label>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("factory.payrollRunDialogs.notesOptional")}</Label>
              <Input
                value={payroll.runForm.notes}
                onChange={(e) => payroll.setRunForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder={t("factory.payrollRunDialogs.eGMarch2026Payroll")}
                data-testid="input-payroll-notes"
              />
            </div>
          </div>
          <DialogFooter className="shrink-0">
            <Button variant="outline" onClick={() => payroll.setRunOpen(false)}>
              {t("factory.payrollRunDialogs.cancel")}
            </Button>
            <Button
              onClick={() => payroll.previewMutation.mutate()}
              disabled={payroll.previewMutation.isPending}
              data-testid="button-preview-payroll"
            >
              <ChevronDown className="h-4 w-4 me-2" />
              {payroll.previewMutation.isPending ? mt("factory-payroll.loading") : mt("factory-payroll.preview")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Preview Dialog */}
      <PayrollPreviewDialog payroll={payroll} />
    </>
  );
}

/** Pays Hourly and Daily workers from approved terminal hours instead of the manual register. */
function MachineAttendanceOption({ payroll }: { payroll: FactoryPayrollState }) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <div className="rounded-md border p-3 space-y-1">
      <label className="flex items-center gap-2 text-sm font-medium">
        <Checkbox
          checked={payroll.runForm.useApprovedMachineHours}
          onCheckedChange={(value) => payroll.setRunForm((f) => ({ ...f, useApprovedMachineHours: value === true }))}
        />
        {t("factory.payrollRunDialogs.useApprovedMachineAttendanceHourlyDaily")}
      </label>
      <p className="text-xs text-muted-foreground">{t("factory.payrollRunDialogs.requiresEveryDateInThePeriod")}</p>
    </div>
  );
}

function PeriodStartSection({ payroll }: { payroll: FactoryPayrollState }) {
  return (
    <Input
      type="date"
      value={payroll.runForm.periodStart}
      onChange={(e) => payroll.setRunForm((f) => ({ ...f, periodStart: e.target.value }))}
      data-testid="input-period-start"
    />
  );
}
