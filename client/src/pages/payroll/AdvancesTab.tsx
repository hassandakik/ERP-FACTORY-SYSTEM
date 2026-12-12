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

export function AdvancesTab(props: AdvancesTabProps) {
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
      <TableHead>Worker</TableHead>
      <TableHead>Date</TableHead>
      <TableHead className="text-end">Amount</TableHead>
      <TableHead className="text-end">Remaining</TableHead>
      <TableHead>Type</TableHead>
      <TableHead>Status</TableHead>
      <TableHead>Notes</TableHead>
      <TableHead className="text-end">Actions</TableHead>
    </TableRow>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <SectionHeading className="max-sm:text-xl">Advances + Deductions</SectionHeading>
          <p className="text-muted-foreground">Manage and track worker salary advances and repayments</p>
        </div>
      </div>

      <Tabs value={advancesTab} onValueChange={(value) => isPayrollAdvancesTab(value) && setAdvancesTab(value)}>
        <TabsList aria-label="Advance and deduction sections">
          <TabsTrigger value="advances">Advances</TabsTrigger>
          <TabsTrigger value="repayments">Repayments</TabsTrigger>
          <TabsTrigger value="worker-deductions">Worker Deductions</TabsTrigger>
        </TabsList>

        {/* ── Advances sub-tab ── */}
        <TabsContent value="advances" className="space-y-4 pt-4">
          {/* Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="border rounded-md p-4 flex items-center gap-3">
              <Banknote className="h-8 w-8 text-blue-500 shrink-0" />
              <div>
                <p className="text-xs text-muted-foreground">Total Given</p>
                <p className="text-lg font-bold">{formatAmount(stats.total)}</p>
              </div>
            </div>
            <div className="border rounded-md p-4 flex items-center gap-3">
              <TrendingDown className="h-8 w-8 text-warning-soft-foreground shrink-0" />
              <div>
                <p className="text-xs text-muted-foreground">Outstanding</p>
                <p className="text-lg font-bold">{formatAmount(stats.outstanding)}</p>
              </div>
            </div>
            <div className="border rounded-md p-4 flex items-center gap-3">
              <Activity className="h-8 w-8 text-success-soft-foreground shrink-0" />
              <div>
                <p className="text-xs text-muted-foreground">Active Advances</p>
                <p className="text-lg font-bold">{stats.active}</p>
              </div>
            </div>
          </div>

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
                      No outstanding advances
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
                  <Badge variant="success">Fully Paid</Badge>
                  <span className="text-muted-foreground">
                    {paid.length} advance{paid.length !== 1 ? "s" : ""}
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
        {deductionsFailed ? <TabsContent value="worker-deductions"><p role="alert" className="p-4">{deductionsError?.message ?? "Complete worker deductions are unavailable."}</p></TabsContent> : <AdvancesTabTabsContentSection
          deductionsLoading={deductionsLoading}
          deleteWorkerDeductionMutation={deleteWorkerDeductionMutation}
          formatAmount={formatAmount}
          formatDisplayDate={formatDisplayDate}
          recordChanges={recordChanges}
          setAddWorkerDeductionDialogOpen={setAddWorkerDeductionDialogOpen}
          workerDeductions={workerDeductions}
        />}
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
