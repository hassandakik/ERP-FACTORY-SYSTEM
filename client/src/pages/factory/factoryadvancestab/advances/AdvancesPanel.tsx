import { useState } from "react";
import type { AdvanceRecord } from "../types";
import { ReceiveRepaymentDialog } from "../dialogs/ReceiveRepaymentDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { fmt } from "../utils";
import { BulkAdvanceDialog } from "../dialogs/BulkAdvanceDialog";
import { RecordAdvanceDialog } from "../dialogs/RecordAdvanceDialog";
import { ReverseAdvanceDialog } from "../dialogs/ReverseAdvanceDialog";
import { RepaymentAuditDialog } from "../dialogs/RepaymentAuditDialog";
import { CashAccountAdjustmentDialog } from "../dialogs/CashAccountAdjustmentDialog";
import { RepayByMonthDialog } from "../dialogs/RepayByMonthDialog";
import { ConfirmRepaymentDialog } from "../dialogs/ConfirmRepaymentDialog";
import { PostAccountingPreviewDialog } from "../dialogs/PostAccountingPreviewDialog";
import { ReconcileBalancesDialog } from "../dialogs/ReconcileBalancesDialog";
import type { useAdvancesModel } from "./useAdvancesModel";
import { useAdvancesPanelState } from "./useAdvancesPanelState";
import { AdvancesPanelSection } from "./AdvancesPanelSection";
import { AdvancesToolbar } from "./AdvancesToolbar";
import { AdvancesStatsCards } from "./AdvancesStatsCards";
import { AdvancesBulkSelectionBar } from "./AdvancesBulkSelectionBar";

export function AdvancesPanel(props: { model: ReturnType<typeof useAdvancesModel> }) {
  const [repayTarget, setRepayTarget] = useState<AdvanceRecord | null>(null);
  const {
    addOpen,
    advances,
    auditCashBalance,
    auditData,
    auditLoading,
    bulkAmounts,
    bulkCashAccountId,
    bulkForm,
    bulkMutation,
    bulkOpen,
    bulkSelected,
    bulkUpdateCashAccountMutation,
    canChangeExistingRecords,
    cashAccounts,
    cashAdjForm,
    cashAdjMutation,
    cashAdjOpen,
    confirmRepay,
    createMutation,
    deleteMutation,
    deleteTarget,
    filterStatus,
    filterWorker,
    filtered,
    form,
    formatDate,
    isLoading,
    postAccountingMutation,
    postAccountingOpen,
    postCashAccountId,
    reconcileMutation,
    reconcileOpen,
    reconcilePreview,
    reconcilePreviewLoading,
    refetchAudit,
    repayAuditForm,
    repayAuditMutation,
    repayAuditOpen,
    repayByMonthExpanded,
    repayByMonthForm,
    repayByMonthMutation,
    repayByMonthOpen,
    repayingMonth,
    reverseMutation,
    reverseTarget,
    selectedIds,
    setAddOpen,
    setBulkAmounts,
    setBulkCashAccountId,
    setBulkForm,
    setBulkOpen,
    setBulkSelected,
    setCashAdjForm,
    setCashAdjOpen,
    setConfirmRepay,
    setDeleteTarget,
    setFilterStatus,
    setFilterWorker,
    setForm,
    setPostAccountingOpen,
    setPostCashAccountId,
    setReconcileOpen,
    setRepayAuditForm,
    setRepayAuditOpen,
    setRepayByMonthExpanded,
    setRepayByMonthForm,
    setRepayByMonthOpen,
    setRepayingMonth,
    setReverseTarget,
    setSelectedIds,
    stats,
    unvouchered,
    unvoucheredLoading,
    workers,
  } = useAdvancesPanelState(props);
  return (
    <div className="space-y-5">
      {/* Stats pills */}
      <AdvancesStatsCards isLoading={isLoading} stats={stats} />

      {/* Filter + actions row */}
      <AdvancesToolbar
        canChangeExistingRecords={canChangeExistingRecords}
        filterStatus={filterStatus}
        filterWorker={filterWorker}
        filtered={filtered}
        formatDate={formatDate}
        setAddOpen={setAddOpen}
        setBulkOpen={setBulkOpen}
        setCashAdjOpen={setCashAdjOpen}
        setFilterStatus={setFilterStatus}
        setFilterWorker={setFilterWorker}
        setPostAccountingOpen={setPostAccountingOpen}
        setReconcileOpen={setReconcileOpen}
        setRepayAuditOpen={setRepayAuditOpen}
        setRepayByMonthOpen={setRepayByMonthOpen}
        workers={workers}
      />

      {/* Bulk action bar — visible when rows are selected */}
      {selectedIds.size > 0 && (
        <AdvancesBulkSelectionBar
          selectedIds={selectedIds}
          setSelectedIds={setSelectedIds}
          canChangeExistingRecords={canChangeExistingRecords}
          cashAccounts={cashAccounts}
          bulkCashAccountId={bulkCashAccountId}
          setBulkCashAccountId={setBulkCashAccountId}
          bulkUpdateCashAccountMutation={bulkUpdateCashAccountMutation}
        />
      )}

      {/* Table */}
      <AdvancesPanelSection
        onRepay={setRepayTarget}
        canChangeExistingRecords={canChangeExistingRecords}
        filterStatus={filterStatus}
        filterWorker={filterWorker}
        filtered={filtered}
        formatDate={formatDate}
        isLoading={isLoading}
        selectedIds={selectedIds}
        setDeleteTarget={setDeleteTarget}
        setReverseTarget={setReverseTarget}
        setSelectedIds={setSelectedIds}
      />

      {canChangeExistingRecords && repayTarget && (
        <ReceiveRepaymentDialog advance={repayTarget} onClose={() => setRepayTarget(null)} />
      )}

      <BulkAdvanceDialog
        bulkAmounts={bulkAmounts}
        bulkForm={bulkForm}
        bulkMutation={bulkMutation}
        bulkOpen={bulkOpen}
        bulkSelected={bulkSelected}
        cashAccounts={cashAccounts}
        setBulkAmounts={setBulkAmounts}
        setBulkForm={setBulkForm}
        setBulkOpen={setBulkOpen}
        setBulkSelected={setBulkSelected}
        workers={workers}
      />

      <RecordAdvanceDialog
        addOpen={addOpen}
        cashAccounts={cashAccounts}
        createMutation={createMutation}
        form={form}
        setAddOpen={setAddOpen}
        setForm={setForm}
        workers={workers}
      />

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Advance</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this advance of {fmt(deleteTarget?.amount)} for {deleteTarget?.workerName}
              ?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} data-testid="button-cancel-delete">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              disabled={deleteMutation.isPending}
              data-testid="button-confirm-delete"
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reverse Advance Dialog */}
      <ReverseAdvanceDialog
        reverseMutation={reverseMutation}
        reverseTarget={reverseTarget}
        setReverseTarget={setReverseTarget}
      />

      {/* ── Repayment Audit Dialog ── */}
      <RepaymentAuditDialog
        auditCashBalance={auditCashBalance}
        auditData={auditData}
        auditLoading={auditLoading}
        cashAccounts={cashAccounts}
        formatDate={formatDate}
        refetchAudit={refetchAudit}
        repayAuditForm={repayAuditForm}
        repayAuditMutation={repayAuditMutation}
        repayAuditOpen={repayAuditOpen}
        setRepayAuditForm={setRepayAuditForm}
        setRepayAuditOpen={setRepayAuditOpen}
      />

      {/* ── Cash Account Adjustment Dialog ── */}
      <CashAccountAdjustmentDialog
        cashAccounts={cashAccounts}
        cashAdjForm={cashAdjForm}
        cashAdjMutation={cashAdjMutation}
        cashAdjOpen={cashAdjOpen}
        setCashAdjForm={setCashAdjForm}
        setCashAdjOpen={setCashAdjOpen}
      />

      {/* ── Repay by Month Dialog ── */}
      <RepayByMonthDialog
        advances={advances}
        cashAccounts={cashAccounts}
        repayByMonthExpanded={repayByMonthExpanded}
        repayByMonthForm={repayByMonthForm}
        repayByMonthMutation={repayByMonthMutation}
        repayByMonthOpen={repayByMonthOpen}
        repayingMonth={repayingMonth}
        setConfirmRepay={setConfirmRepay}
        setRepayByMonthExpanded={setRepayByMonthExpanded}
        setRepayByMonthForm={setRepayByMonthForm}
        setRepayByMonthOpen={setRepayByMonthOpen}
        setRepayingMonth={setRepayingMonth}
      />

      {/* ── Confirm Repay Dialog ── */}
      <ConfirmRepaymentDialog
        cashAccounts={cashAccounts}
        confirmRepay={confirmRepay}
        repayByMonthForm={repayByMonthForm}
        repayByMonthMutation={repayByMonthMutation}
        setConfirmRepay={setConfirmRepay}
        setRepayingMonth={setRepayingMonth}
      />

      <PostAccountingPreviewDialog
        cashAccounts={cashAccounts}
        formatDate={formatDate}
        postAccountingMutation={postAccountingMutation}
        postAccountingOpen={postAccountingOpen}
        postCashAccountId={postCashAccountId}
        setPostAccountingOpen={setPostAccountingOpen}
        setPostCashAccountId={setPostCashAccountId}
        unvouchered={unvouchered}
        unvoucheredLoading={unvoucheredLoading}
      />

      {/* Reconcile confirmation dialog */}
      <ReconcileBalancesDialog
        formatDate={formatDate}
        reconcileMutation={reconcileMutation}
        reconcileOpen={reconcileOpen}
        reconcilePreview={reconcilePreview}
        reconcilePreviewLoading={reconcilePreviewLoading}
        setReconcileOpen={setReconcileOpen}
      />
    </div>
  );
}
