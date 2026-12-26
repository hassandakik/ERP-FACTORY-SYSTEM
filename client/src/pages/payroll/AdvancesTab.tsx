import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Loader2, ChevronDown, ChevronUp, Banknote, TrendingDown, Activity } from "lucide-react";
import { type SalaryAdvance } from "./payrollSchemas";
import { AdvanceReassignDialog } from "./AdvanceReassignDialog";
import { AddWorkerDeductionDialog } from "./AddWorkerDeductionDialog";
import { AdvancesTabSection, useAdvancesTabState, type AdvancesTabProps } from "./useAdvancesTabState";
import {
  AdvancesTabDialogSection,
  AdvancesTabTabsContentSection,
  AdvancesTabTabsContentSection2,
} from "./AdvancesTabDialogSection";
import { isPayrollAdvancesTab, usePayrollAdvancesTab } from "./payrollTabs";
import { AdvanceTableRow } from "./AdvanceTableRow";
import { RecordRepaymentDialog } from "./RecordRepaymentDialog";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export function AdvancesTab(props: AdvancesTabProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  const {
    addWorkerDeductionDialogOpen,
    addWorkerDeductionForm,
    addWorkerDeductionMutation,
    advanceDialogOpen,
    advanceForm,
    advanceMutation,
    advancesLoading,
    canCreateAdvance,
    canReassignAdvance,
    cashAccounts,
    deductionDialogOpen,
    deductionForm,
    deductionMutation,
    deductionsLoading,
    deductionsFailed,
    deductionsError,
    deleteAdvanceMutation,
    deleteWorkerDeductionMutation,
    formatAmount,
    formatDisplayDate,
    modeApiRequest,
    outstanding,
    paid,
    reassignTarget,
    recordChanges,
    repayments,
    repaymentsLoading,
    selectedAdvance,
    selectedCompany,
    setAddWorkerDeductionDialogOpen,
    setAdvanceDialogOpen,
    setDeductionDialogOpen,
    setReassignTarget,
    setSelectedAdvance,
    setShowPaid,
    setStatusFilter,
    setWorkerFilter,
    showPaid,
    stats,
    statusFilter,
    workerDeductions,
    workerFilter,
    workerStaff,
  } = useAdvancesTabState(props);
  const [advancesTab, setAdvancesTab] = usePayrollAdvancesTab();

  if (advancesLoading) {
    return (
      <div className="flex items-center justify-center p-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const renderAdvanceRows = (rows: SalaryAdvance[]) =>
    rows.map((advance) => (
      <AdvanceTableRow
        key={advance.id}
        advance={advance}
        formatDisplayDate={formatDisplayDate}
        formatAmount={formatAmount}
        canReassignAdvance={canReassignAdvance}
        setReassignTarget={setReassignTarget}
        recordChanges={recordChanges}
        setSelectedAdvance={setSelectedAdvance}
        deductionForm={deductionForm}
        setDeductionDialogOpen={setDeductionDialogOpen}
        deleteAdvanceMutation={deleteAdvanceMutation}
      />
    ));

  const advanceTableHeaders = (
    <TableRow>
      <TableHead>{t("payroll.worker")}</TableHead>
      <TableHead>{t("payroll.date")}</TableHead>
      <TableHead className="text-end">{t("payroll.amount")}</TableHead>
      <TableHead className="text-end">{t("payroll.remaining")}</TableHead>
      <TableHead>{t("payroll.type")}</TableHead>
      <TableHead>{t("payroll.status")}</TableHead>
      <TableHead>{t("payroll.notes")}</TableHead>
      <TableHead className="text-end">{t("payroll.actions")}</TableHead>
    </TableRow>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <SectionHeading className="max-sm:text-xl">{t("payroll.advancesDeductions")}</SectionHeading>
          <p className="text-muted-foreground">{t("payroll.manageTrackWorker")}</p>
        </div>
      </div>

      <Tabs value={advancesTab} onValueChange={(value) => isPayrollAdvancesTab(value) && setAdvancesTab(value)}>
        <TabsList aria-label={t("payroll.advanceDeduction")}>
          <TabsTrigger value="advances">{t("payroll.advances")}</TabsTrigger>
          <TabsTrigger value="repayments">{t("payroll.repayments")}</TabsTrigger>
          <TabsTrigger value="worker-deductions">{t("payroll.workerDeductions")}</TabsTrigger>
        </TabsList>

        {/* ── Advances sub-tab ── */}
        <TabsContent value="advances" className="space-y-4 pt-4">
          {/* Stats */}
          <TotalGivenSection formatAmount={formatAmount} stats={stats} />

          {/* Filters + actions */}
          <AdvancesTabSection
            canCreateAdvance={canCreateAdvance}
            setAdvanceDialogOpen={setAdvanceDialogOpen}
            setStatusFilter={setStatusFilter}
            setWorkerFilter={setWorkerFilter}
            statusFilter={statusFilter}
            workerFilter={workerFilter}
            workerStaff={workerStaff}
          />

          {/* Outstanding table */}
          <div className="border rounded-md">
            <Table mobileLayout="cards">
              <TableHeader>{advanceTableHeaders}</TableHeader>
              <TableBody>
                {outstanding.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                      {t("payroll.noOutstanding")}
                    </TableCell>
                  </TableRow>
                ) : (
                  renderAdvanceRows(outstanding)
                )}
              </TableBody>
            </Table>
          </div>

          {/* Collapsible fully-paid section */}
          {paid.length > 0 && (
            <div className="border rounded-md overflow-hidden">
              <button
                className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium hover:bg-muted/40 transition-colors"
                onClick={() => setShowPaid((v) => !v)}
                data-testid="button-toggle-paid-advances"
              >
                <span className="flex items-center gap-2">
                  <Badge variant="success">{t("payroll.fullyPaid")}</Badge>
                  <span className="text-muted-foreground">
                    {tNode("payroll.advancesLabel", { count: paid.length })}
                  </span>
                </span>
                {showPaid ? (
                  <ChevronUp className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                )}
              </button>
              {showPaid && (
                <Table mobileLayout="cards">
                  <TableHeader>{advanceTableHeaders}</TableHeader>
                  <TableBody>{renderAdvanceRows(paid)}</TableBody>
                </Table>
              )}
            </div>
          )}
        </TabsContent>

        {/* ── Repayments sub-tab ── */}
        <AdvancesTabTabsContentSection2
          formatAmount={formatAmount}
          formatDisplayDate={formatDisplayDate}
          repayments={repayments}
          repaymentsLoading={repaymentsLoading}
        />

        {/* ── Worker Deductions sub-tab ── */}
        {deductionsFailed ? (
          <TabsContent value="worker-deductions">
            <p role="alert" className="p-4">
              {deductionsError?.message ?? t("payroll.completeWorker")}
            </p>
          </TabsContent>
        ) : (
          <AdvancesTabTabsContentSection
            deductionsLoading={deductionsLoading}
            deleteWorkerDeductionMutation={deleteWorkerDeductionMutation}
            formatAmount={formatAmount}
            formatDisplayDate={formatDisplayDate}
            recordChanges={recordChanges}
            setAddWorkerDeductionDialogOpen={setAddWorkerDeductionDialogOpen}
            workerDeductions={workerDeductions}
          />
        )}
      </Tabs>

      <AdvanceReassignDialog
        target={reassignTarget}
        workers={workerStaff}
        companyId={selectedCompany?.id}
        apiRequest={modeApiRequest}
        onClose={() => setReassignTarget(null)}
      />

      {/* ── Add Advance Dialog ── */}
      <AdvancesTabDialogSection
        advanceDialogOpen={advanceDialogOpen}
        advanceForm={advanceForm}
        advanceMutation={advanceMutation}
        cashAccounts={cashAccounts}
        setAdvanceDialogOpen={setAdvanceDialogOpen}
        workerStaff={workerStaff}
      />

      {/* ── Add Worker Deduction Dialog ── */}
      <AddWorkerDeductionDialog
        open={addWorkerDeductionDialogOpen}
        onOpenChange={setAddWorkerDeductionDialogOpen}
        form={addWorkerDeductionForm}
        workerStaff={workerStaff}
        isPending={addWorkerDeductionMutation.isPending}
        onSubmit={(data) => addWorkerDeductionMutation.mutateAsync(data)}
      />

      {/* ── Record Repayment Dialog ── */}
      <RecordRepaymentDialog
        deductionDialogOpen={deductionDialogOpen}
        setDeductionDialogOpen={setDeductionDialogOpen}
        selectedAdvance={selectedAdvance}
        deductionForm={deductionForm}
        deductionMutation={deductionMutation}
      />
    </div>
  );
}

function TotalGivenSection({
  formatAmount,
  stats,
}: {
  formatAmount: ReturnType<typeof useAdvancesTabState>["formatAmount"];
  stats: ReturnType<typeof useAdvancesTabState>["stats"];
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div className="border rounded-md p-4 flex items-center gap-3">
        <Banknote className="h-8 w-8 text-blue-500 shrink-0" />
        <div>
          <p className="text-xs text-muted-foreground">{t("payroll.totalGiven")}</p>
          <p className="text-lg font-bold">{formatAmount(stats.total)}</p>
        </div>
      </div>
      <div className="border rounded-md p-4 flex items-center gap-3">
        <TrendingDown className="h-8 w-8 text-warning-soft-foreground shrink-0" />
        <div>
          <p className="text-xs text-muted-foreground">{t("payroll.outstanding")}</p>
          <p className="text-lg font-bold">{formatAmount(stats.outstanding)}</p>
        </div>
      </div>
      <div className="border rounded-md p-4 flex items-center gap-3">
        <Activity className="h-8 w-8 text-success-soft-foreground shrink-0" />
        <div>
          <p className="text-xs text-muted-foreground">{t("payroll.activeAdvances")}</p>
          <p className="text-lg font-bold">{stats.active}</p>
        </div>
      </div>
    </div>
  );
}
