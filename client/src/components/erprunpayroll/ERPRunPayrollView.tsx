import { Loader2, PlayCircle, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ERPRunPayrollViewLoading } from "./ERPRunPayrollViewLoading";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import {
  ERPRunPayrollViewSection,
  useERPRunPayrollViewState,
  type ERPRunPayrollViewProps,
} from "./ERPRunPayrollViewSection";
import {
  ERPRunPayrollViewDialogSection,
  ERPRunPayrollViewTabsContentSection,
} from "./ERPRunPayrollViewTabsContentSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export function ERPRunPayrollView(props: ERPRunPayrollViewProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  const {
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
  } = useERPRunPayrollViewState(props);

  if (isLoading) {
    return <ERPRunPayrollViewLoading />;
  }

  return (
    <div className="space-y-4">
      <Tabs
        value={activeTab}
        onValueChange={(v) => {
          if (v === "run" || v === "history") setActiveTab(v);
          setStep(1);
        }}
      >
        <TabsList aria-label={t("payroll.payrollRunSections")}>
          <TabsTrigger value="run" data-testid="tab-run-payroll">
            <PlayCircle className="h-4 w-4 me-2" />
            {t("payroll.runPayroll")}
          </TabsTrigger>
          <TabsTrigger value="history" data-testid="tab-payroll-history">
            <History className="h-4 w-4 me-2" />
            {t("payroll.payrollHistory")}
            {payrollRuns.filter((r) => r.status === "DRAFT").length > 0 && (
              <Badge variant="outline" className="ms-2 text-xs no-default-active-elevate">
                {payrollRuns.filter((r) => r.status === "DRAFT").length} {t("payroll.draftLabel")}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="run" className="mt-4">
          {/* Step 1 (worker selection) is CompactRunPayrollSelection; this view shows step 2. */}
          <ERPRunPayrollViewSection
            advanceBalanceByEmployee={advanceBalanceByEmployee}
            canCreate={canCreate}
            formatAmount={formatAmount}
            previewDate={previewDate}
            previewItems={previewItems}
            previewNotes={previewNotes}
            previewTotalBase={previewTotalBase}
            previewTotalNet={previewTotalNet}
            saveDraftMutation={saveDraftMutation}
            setPreviewDate={setPreviewDate}
            setPreviewNotes={setPreviewNotes}
            setStep={setStep}
            updateDeduction={updateDeduction}
          />
        </TabsContent>

        {/* ── TAB 2: Payroll History ──────────────────────────────────────── */}
        <ERPRunPayrollViewTabsContentSection
          cashAccounts={cashAccounts}
          canChangeExistingRecords={canChangeExistingRecords}
          exportRunExcel={exportRunExcel}
          formatAmount={formatAmount}
          payrollRuns={payrollRuns}
          printRun={printRun}
          runsLoading={runsLoading}
          setDeleteRunId={setDeleteRunId}
          setPayAccountId={setPayAccountId}
          setPayDialogRun={setPayDialogRun}
          setUndoRunId={setUndoRunId}
        />
      </Tabs>

      {/* ── Pay Dialog ─────────────────────────────────────────────────────── */}
      <ERPRunPayrollViewDialogSection
        cashAccounts={cashAccounts}
        formatAmount={formatAmount}
        payAccountId={payAccountId}
        payDialogRun={payDialogRun}
        payRunMutation={payRunMutation}
        setPayAccountId={setPayAccountId}
        setPayDialogRun={setPayDialogRun}
      />

      {/* ── Delete Confirmation ─────────────────────────────────────────────── */}
      <AlertDialog
        open={!!deleteRunId}
        onOpenChange={(open) => {
          if (!open) setDeleteRunId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("payroll.deleteDraft")}</AlertDialogTitle>
            <AlertDialogDescription>{t("payroll.draftPayrollRun")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("payroll.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteRunId && deleteRunMutation.mutate(deleteRunId)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="button-confirm-delete"
            >
              {deleteRunMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("payroll.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Undo Confirmation ───────────────────────────────────────────────── */}
      <AlertDialog
        open={!!undoRunId}
        onOpenChange={(open) => {
          if (!open) setUndoRunId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("payroll.undoPayrollRun")}</AlertDialogTitle>
            <AlertDialogDescription>{t("payroll.reversePayroll")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("payroll.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => undoRunId && undoRunMutation.mutate(undoRunId)}
              className="bg-destructive text-destructive-foreground"
              data-testid="button-confirm-undo"
            >
              {undoRunMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("payroll.undoPayroll")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
