import type { Dispatch, SetStateAction } from "react";
// Extracted from ./FactoryWorkerAdvancesPanelCardSection.tsx
import { Button } from "@/components/ui/button";
import { CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { AdvanceRow } from "./components/AdvanceRow";
import { useFactoryWorkerAdvancesPanelState } from "./useFactoryWorkerAdvancesPanelState";

import { toIsoLocalDate } from "@/lib/format/dates";
import { WorkerAdvanceInputFields } from "./WorkerAdvanceInputFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
export function FactoryWorkerAdvancesPanelCardSectionCardContent({
  advanceAmount,
  advanceCashAccountId,
  advanceDate,
  advanceNotes,
  advanceRepaymentType,
  canChangeExistingRecords,
  cashAccounts,
  createAdvanceMutation,
  expandedAdvanceId,
  formatDate,
  setAdvanceAmount,
  setAdvanceCashAccountId,
  setAdvanceDate,
  setAdvanceNotes,
  setAdvanceRepaymentType,
  setExpandedAdvanceId,
  setRepayAdvanceId,
  setRepayAmount,
  setRepayCashAccountId,
  setRepayDate,
  setRepayNotes,
  setShowAdvanceForm,
  showAdvanceForm,
  workerAdvances,
  wrapAdminAction,
}: Pick<
  Pick<
    ReturnType<typeof useFactoryWorkerAdvancesPanelState>,
    | "advanceAmount"
    | "advanceCashAccountId"
    | "advanceDate"
    | "advanceNotes"
    | "advanceRepaymentType"
    | "canChangeExistingRecords"
    | "cashAccounts"
    | "createAdvanceMutation"
    | "expandedAdvanceId"
    | "formatDate"
    | "getEndOfMonth"
    | "setAdvanceAmount"
    | "setAdvanceCashAccountId"
    | "setAdvanceDate"
    | "setAdvanceNotes"
    | "setAdvanceRepaymentType"
    | "setBulkRepayCashAccountId"
    | "setBulkRepayDates"
    | "setBulkRepayOpen"
    | "setExpandedAdvanceId"
    | "setRepayAdvanceId"
    | "setRepayAmount"
    | "setRepayCashAccountId"
    | "setRepayDate"
    | "setRepayNotes"
    | "setShowAdvanceForm"
    | "showAdvanceForm"
    | "workerAdvances"
    | "wrapAdminAction"
  >,
  | "advanceAmount"
  | "advanceCashAccountId"
  | "advanceDate"
  | "advanceNotes"
  | "advanceRepaymentType"
  | "canChangeExistingRecords"
  | "cashAccounts"
  | "createAdvanceMutation"
  | "expandedAdvanceId"
  | "formatDate"
  | "setAdvanceAmount"
  | "setAdvanceCashAccountId"
  | "setAdvanceDate"
  | "setAdvanceNotes"
  | "setAdvanceRepaymentType"
  | "setExpandedAdvanceId"
  | "setRepayAdvanceId"
  | "setRepayAmount"
  | "setRepayCashAccountId"
  | "setRepayDate"
  | "setRepayNotes"
  | "setShowAdvanceForm"
  | "showAdvanceForm"
  | "workerAdvances"
  | "wrapAdminAction"
>) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const fmt = useDisplayUsdFormatter();
  return (
    <CardContent className="p-0">
      {showAdvanceForm && (
        <div className="p-4 border-b space-y-3">
          <WorkerAdvanceInputFields
            {...{ advanceDate, setAdvanceDate, advanceAmount, setAdvanceAmount, advanceNotes, setAdvanceNotes }}
          />
          <div className="flex items-center gap-3 flex-wrap">
            <div className="space-y-1">
              <Label className="text-xs">{t("factory-staff.repaymentType")}</Label>
              <Select value={advanceRepaymentType} onValueChange={(v) => setAdvanceRepaymentType(v)}>
                <SelectTrigger className="w-48" data-testid="select-advance-repayment-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="salary_deduction">{t("factory-staff.deductFromSalary")}</SelectItem>
                  <SelectItem value="manual_repayment">{t("factory-staff.manualRepaymentLoan")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("factory-staff.cashAccountOptional")}</Label>
              <Select value={advanceCashAccountId} onValueChange={setAdvanceCashAccountId}>
                <SelectTrigger className="w-48" data-testid="select-advance-cash-account">
                  <SelectValue placeholder={t("factory-staff.noneNoCashDeduction")} />
                </SelectTrigger>
                <SelectContent>
                  {(cashAccounts || []).map((a) => (
                    <SelectItem key={a.id} value={String(a.id)}>
                      {a.name} ({a.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-2 mt-auto pt-4">
              <Button
                size="sm"
                onClick={() =>
                  wrapAdminAction(
                    () =>
                      createAdvanceMutation.mutate({
                        advanceDate,
                        amount: advanceAmount,
                        notes: advanceNotes,
                        repaymentType: advanceRepaymentType,
                        ...(advanceCashAccountId ? { cashAccountId: parseInt(advanceCashAccountId) } : {}),
                      }),
                    t("factory-staff.saveAdvance")
                  )
                }
                disabled={!advanceAmount || parseFloat(advanceAmount) <= 0 || createAdvanceMutation.isPending}
                data-testid="button-save-advance"
              >
                {createAdvanceMutation.isPending ? t("factory-staff.saving2") : t("factory-staff.save")}
              </Button>
              <CancelButton setShowAdvanceForm={setShowAdvanceForm} />
            </div>
          </div>
        </div>
      )}
      <Table mobileLayout="cards">
        <AdvancesTableHeader />
        <TableBody>
          {!workerAdvances || workerAdvances.length === 0 ? (
            <TableRow>
              <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                {t("factory-staff.noAdvancesRecorded")}
              </TableCell>
            </TableRow>
          ) : (
            (() => {
              const salaryAdvances = workerAdvances.filter((a) => a.repaymentType !== "manual_repayment");
              const loanAdvances = workerAdvances.filter((a) => a.repaymentType === "manual_repayment");
              const renderRows = (list: typeof workerAdvances, isLoan: boolean) =>
                list.map((adv) => {
                  const isExpanded = expandedAdvanceId === adv.id;
                  return (
                    <AdvanceRow
                      key={adv.id}
                      adv={adv}
                      isLoan={isLoan}
                      isExpanded={isExpanded}
                      onToggleExpand={() => setExpandedAdvanceId(isExpanded ? null : adv.id)}
                      onRepay={
                        canChangeExistingRecords
                          ? () => {
                              setRepayAdvanceId(adv.id);
                              setRepayDate(toIsoLocalDate(new Date()));
                              setRepayAmount("");
                              setRepayCashAccountId("");
                              setRepayNotes("");
                            }
                          : undefined
                      }
                      formatDate={formatDate}
                      fmt={fmt}
                    />
                  );
                });
              return (
                <>
                  {salaryAdvances.length > 0 && (
                    <>
                      <TableRow>
                        <TableCell
                          colSpan={8}
                          className="bg-muted/50 py-1.5 px-3 text-xs font-semibold text-muted-foreground"
                        >
                          {tNode("factory-staff.salaryDeductionAdvances", { count: salaryAdvances.length })}
                        </TableCell>
                      </TableRow>
                      {renderRows(salaryAdvances, false)}
                    </>
                  )}
                  {loanAdvances.length > 0 && (
                    <>
                      <TableRow>
                        <TableCell
                          colSpan={8}
                          className="bg-muted/50 py-1.5 px-3 text-xs font-semibold text-muted-foreground"
                        >
                          {tNode("factory-staff.loanManualRepaymentAdvances", { count: loanAdvances.length })}
                        </TableCell>
                      </TableRow>
                      {renderRows(loanAdvances, true)}
                    </>
                  )}
                </>
              );
            })()
          )}
        </TableBody>
      </Table>
    </CardContent>
  );
}

function AdvancesTableHeader() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead className="w-8">
          <span className="sr-only">{t("factory-staff.repaymentHistory")}</span>
        </TableHead>
        <TableHead>{t("factory-staff.date2")}</TableHead>
        <TableHead className="text-end">{t("factory-staff.amount")}</TableHead>
        <TableHead className="text-end">{t("factory-staff.remaining2")}</TableHead>
        <TableHead>{t("factory-staff.type")}</TableHead>
        <TableHead>{t("factory-staff.status")}</TableHead>
        <TableHead>{t("factory-staff.notes")}</TableHead>
        <TableHead className="w-24">
          <span className="sr-only">{t("factory-staff.actions")}</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

function CancelButton({ setShowAdvanceForm }: { setShowAdvanceForm: Dispatch<SetStateAction<boolean>> }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Button size="sm" variant="outline" onClick={() => setShowAdvanceForm(false)} data-testid="button-cancel-advance">
      {t("factory-staff.cancel")}
    </Button>
  );
}
