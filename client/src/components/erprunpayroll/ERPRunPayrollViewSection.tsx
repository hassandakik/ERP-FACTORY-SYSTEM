import { DataTable } from "@/components/ui/data-table";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./ERPRunPayrollView.tsx to keep that module under the source-size cap.
import { ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { UNGROUPED_WORKERS } from "./erpRunPayrollPreviewItems";
import type { PreviewItem } from "./types";
import type { useERPRunPayrollModel } from "./useERPRunPayrollModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export interface ERPRunPayrollViewProps {
  model: ReturnType<typeof useERPRunPayrollModel>;
}

export function useERPRunPayrollViewState({ model }: ERPRunPayrollViewProps) {
  const {
    activeTab,
    setActiveTab,
    canChangeExistingRecords,
    canCreate,
    setStep,
    previewItems,
    previewDate,
    setPreviewDate,
    previewNotes,
    setPreviewNotes,
    payDialogRun,
    setPayDialogRun,
    payAccountId,
    setPayAccountId,
    deleteRunId,
    setDeleteRunId,
    undoRunId,
    setUndoRunId,
    payrollRuns,
    runsLoading,
    cashAccounts,
    advanceBalanceByEmployee,
    updateDeduction,
    saveDraftMutation,
    payRunMutation,
    deleteRunMutation,
    undoRunMutation,
    printRun,
    exportRunExcel,
    isLoading,
    previewTotalNet,
    previewTotalBase,
    formatAmount,
  } = model;
  return {
    activeTab,
    advanceBalanceByEmployee,
    canChangeExistingRecords,
    canCreate,
    cashAccounts,
    deleteRunId,
    deleteRunMutation,
    exportRunExcel,
    formatAmount,
    isLoading,
    payAccountId,
    payDialogRun,
    payRunMutation,
    payrollRuns,
    previewDate,
    previewItems,
    previewNotes,
    previewTotalBase,
    previewTotalNet,
    printRun,
    runsLoading,
    saveDraftMutation,
    setActiveTab,
    setDeleteRunId,
    setPayAccountId,
    setPayDialogRun,
    setPreviewDate,
    setPreviewNotes,
    setStep,
    setUndoRunId,
    undoRunId,
    undoRunMutation,
    updateDeduction,
  };
}

export function ERPRunPayrollViewSection({
  advanceBalanceByEmployee,
  canCreate,
  formatAmount,
  previewDate,
  previewItems,
  previewNotes,
  previewTotalBase,
  previewTotalNet,
  saveDraftMutation,
  setPreviewDate,
  setPreviewNotes,
  setStep,
  updateDeduction,
}: Pick<
  ReturnType<typeof useERPRunPayrollViewState>,
  | "advanceBalanceByEmployee"
  | "canCreate"
  | "formatAmount"
  | "previewDate"
  | "previewItems"
  | "previewNotes"
  | "previewTotalBase"
  | "previewTotalNet"
  | "saveDraftMutation"
  | "setPreviewDate"
  | "setPreviewNotes"
  | "setStep"
  | "updateDeduction"
>) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setStep(1)} data-testid="button-back-to-select">
            <ArrowLeft className="h-4 w-4 me-1 rtl:-scale-x-100" />
            {t("payroll.back")}
          </Button>
          <h3 className="font-semibold text-sm">{tNode("payroll.payrollPreview", { count: previewItems.length })}</h3>
        </div>
        <div className="flex items-center gap-2">
          {canCreate("POST", "/api/payroll/runs") && (
            <Button
              onClick={() => saveDraftMutation.mutate()}
              disabled={saveDraftMutation.isPending || previewTotalNet <= 0}
              data-testid="button-save-draft"
            >
              {saveDraftMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 me-2 animate-spin" />
                  {t("payroll.savingLabel")}
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 me-2" />
                  {t("payroll.saveDraft")}
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{uiLabel("payrollDate")}</Label>
          <Input
            type="date"
            value={previewDate}
            onChange={(e) => setPreviewDate(e.target.value)}
            data-testid="input-preview-date"
          />
        </div>
        <div className="space-y-2">
          <Label>{t("payroll.notesOptionalLabel")}</Label>
          <Input
            placeholder={t("payroll.eGMarch2026")}
            value={previewNotes}
            onChange={(e) => setPreviewNotes(e.target.value)}
            data-testid="input-preview-notes"
          />
        </div>
      </div>

      <div className="border rounded-md overflow-x-auto">
        <PreviewItemsTable {...{ previewItems, advanceBalanceByEmployee, updateDeduction, formatAmount }} />
      </div>
      <div className="flex justify-end gap-6 text-sm text-muted-foreground px-1">
        <span>
          {tNode("payroll.totalBase", {
            previewTotalBase: <span className="font-semibold text-foreground">{formatAmount(previewTotalBase)}</span>,
          })}
        </span>
        <span>
          {tNode("payroll.netPayable", {
            previewTotalNet: <span className="font-semibold text-foreground">{formatAmount(previewTotalNet)}</span>,
          })}
        </span>
      </div>
    </div>
  );
}

function PreviewItemsTable({
  previewItems,
  advanceBalanceByEmployee,
  updateDeduction,
  formatAmount,
}: Pick<
  ERPRunPayrollViewProps["model"],
  "previewItems" | "advanceBalanceByEmployee" | "updateDeduction" | "formatAmount"
>) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <DataTable
      rows={previewItems}
      rowKey={(_, idx) => idx}
      rowProps={(it) => ({ "data-testid": `row-preview-${it.employeeId}` })}
      columns={[
        { id: "worker", header: uiLabel("worker"), className: "font-medium text-sm", cell: (it) => it.employeeName },
        {
          id: "group",
          header: uiLabel("group"),
          className: "text-xs text-muted-foreground",
          headerClassName: "text-muted-foreground text-xs font-medium",
          cell: (it) => (it.groupName === UNGROUPED_WORKERS ? t("payroll.ungrouped") : it.groupName),
        },
        {
          id: "baseSalary",
          header: t("payroll.baseSalary"),
          align: "end",
          className: "text-sm",
          cell: (it) => formatAmount(it.baseSalary),
        },
        {
          id: "advanceDeduction",
          header: uiLabel("advanceDeduction"),
          align: "end",
          headerClassName: "w-40",
          cell: (it, idx) => {
            const advBal = advanceBalanceByEmployee[it.employeeId] || 0;
            return (
              <div className="flex flex-col items-end gap-1">
                <DeductionInput item={it} onChange={(value) => updateDeduction(idx, value)} />
                {advBal > 0 && <AdvanceRemaining remaining={advBal - it.deduction} formatAmount={formatAmount} />}
              </div>
            );
          },
        },
        {
          id: "deductions",
          header: t("payroll.deductions"),
          align: "end",
          className: "text-sm",
          cell: (it) =>
            it.pendingDeductions > 0 ? (
              <span className="text-warning-soft-foreground font-mono">-{formatAmount(it.pendingDeductions)}</span>
            ) : (
              <span className="text-muted-foreground">—</span>
            ),
        },
        {
          id: "netPay",
          header: uiLabel("netPay"),
          align: "end",
          className: "font-semibold text-sm",
          cell: (it) => formatAmount(it.netPay),
          cellProps: (it) => ({ "data-testid": `text-net-${it.employeeId}` }),
        },
      ]}
    />
  );
}

function AdvanceRemaining({ remaining, formatAmount }: { remaining: number; formatAmount: (value: number) => string }) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  return remaining > 0.005 ? (
    <span className="text-xs text-warning-soft-foreground">
      {tNode("payroll.remainingLabel", { remaining: formatAmount(remaining) })}
    </span>
  ) : (
    <span className="text-xs text-success-soft-foreground">{t("payroll.fullyDeducted")}</span>
  );
}

function DeductionInput({ item, onChange }: { item: PreviewItem; onChange: (value: string) => void }) {
  return (
    <NumericInput
      min="0"
      max={String(item.baseSalary)}
      step="0.01"
      placeholder="0.00"
      className="h-8 text-sm w-28 text-end"
      value={item.deduction === 0 ? "" : item.deduction}
      onChange={(e) => onChange(e.target.value)}
      data-testid={`input-deduction-${item.employeeId}`}
    />
  );
}
