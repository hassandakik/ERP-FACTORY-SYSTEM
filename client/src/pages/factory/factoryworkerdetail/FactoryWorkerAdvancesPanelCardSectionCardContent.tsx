import type { Dispatch, SetStateAction } from "react";
// Extracted from ./FactoryWorkerAdvancesPanelCardSection.tsx
import { Button } from "@/components/ui/button";
import { CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useFactoryWorkerAdvancesPanelState } from "./useFactoryWorkerAdvancesPanelState";

import { toIsoLocalDate } from "@/lib/format/dates";
import { WorkerAdvanceInputFields } from "./WorkerAdvanceInputFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { DataTable } from "@/components/ui/data-table";
import { type ReactNode } from "react";
import {
  AdvanceRepayments,
  isLoan,
  workerAdvanceColumns,
  type AdvanceTableRow,
} from "./components/workerAdvanceColumns";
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
  const startRepayment = (adv: { id: number }) => {
    setRepayAdvanceId(adv.id);
    setRepayDate(toIsoLocalDate(new Date()));
    setRepayAmount("");
    setRepayCashAccountId("");
    setRepayNotes("");
  };
  const salaryAdvances = (workerAdvances ?? []).filter((adv) => !isLoan(adv));
  const loanAdvances = (workerAdvances ?? []).filter(isLoan);
  const rows = [
    ...advanceSection(
      "salary",
      tNode("factory-staff.salaryDeductionAdvances", { count: salaryAdvances.length }),
      salaryAdvances
    ),
    ...advanceSection(
      "loan",
      tNode("factory-staff.loanManualRepaymentAdvances", { count: loanAdvances.length }),
      loanAdvances
    ),
  ];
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
      <DataTable
        columns={workerAdvanceColumns({
          t,
          fmt,
          formatDate,
          expandedAdvanceId,
          setExpandedAdvanceId,
          onRepay: canChangeExistingRecords ? startRepayment : undefined,
        })}
        rows={rows}
        rowKey={(row) => (row.kind === "heading" ? row.id : row.adv.id)}
        rowProps={(row) => (row.kind === "advance" ? { "data-testid": `row-worker-advance-${row.adv.id}` } : {})}
        renderRowDetail={(row) =>
          row.kind === "advance" && expandedAdvanceId === row.adv.id ? (
            <AdvanceRepayments adv={row.adv} formatDate={formatDate} fmt={fmt} />
          ) : null
        }
        emptyMessage={t("factory-staff.noAdvancesRecorded")}
        wrapperClassName="rounded-none border-0"
      />
    </CardContent>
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

/** The heading of one type of advance and its advances; nothing when there is none. */
function advanceSection(id: string, title: ReactNode, advances: WorkerAdvance[]): AdvanceTableRow[] {
  if (advances.length === 0) return [];
  return [{ kind: "heading", id, title }, ...advances.map((adv): AdvanceTableRow => ({ kind: "advance", adv }))];
}

type WorkerAdvance = NonNullable<ReturnType<typeof useFactoryWorkerAdvancesPanelState>["workerAdvances"]>[number];
