import { CheckCircle2, Trash2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fmtDate } from "../utils";
import type { FactoryPayrollState } from "../useFactoryPayroll";
import { PayrollPaymentDialogsSection1 } from "./PayrollPaymentDialogsSection1";
import { PayrollPaymentDialogsSection2 } from "./PayrollPaymentDialogsSection2";
import { PayrollPaymentDialogsSection3 } from "./PayrollPaymentDialogsSection3";
import { PayrollPaymentDialogsSection4 } from "./PayrollPaymentDialogsSection4";

export function PayrollPaymentDialogs({ payroll }: { payroll: FactoryPayrollState }) {
  const {
    payOpen,
    setPayOpen,
    payTargetId,
    setPayTargetId,
    payCashAccountId,
    setPayCashAccountId,
    payPaymentDate,
    setPayPaymentDate,
    selectedIds,
    bulkPayOpen,
    setBulkPayOpen,
    bulkCashAccountId,
    setBulkCashAccountId,
    bulkPaymentDate,
    setBulkPaymentDate,
    deleteTargetId,
    setDeleteTargetId,
    undoTargetId,
    setUndoTargetId,
    deleteBatchGroup,
    setDeleteBatchGroup,
    repairOpen,
    setRepairOpen,
    repairResult,
    fixAcctOpen,
    setFixAcctOpen,
    fixAcctTargetId,
    setFixAcctTargetId,
    fixAcctCashId,
    setFixAcctCashId,
    paidPayrollIds,
    printSummaryOpen,
    setPrintSummaryOpen,
    attendanceDetail,
    setAttendanceDetail,
    payrolls,
    cashAccounts,
    markPaidMutation,
    bulkMarkPaidMutation,
    deleteMutation,
    undoMutation,
    batchDeleteMutation,
    repairMutation,
    fixAcctMutation,
    printSummaryPDF,
  } = payroll;
  return (
    <>
      {/* Attendance Detail Dialog */}
      <PayrollPaymentDialogsSection1 attendanceDetail={attendanceDetail} setAttendanceDetail={setAttendanceDetail} />

      {/* Single Pay Dialog */}
      <PayrollPaymentDialogsSection2
        payOpen={payOpen}
        setPayOpen={setPayOpen}
        setPayTargetId={setPayTargetId}
        payPaymentDate={payPaymentDate}
        setPayPaymentDate={setPayPaymentDate}
        payCashAccountId={payCashAccountId}
        setPayCashAccountId={setPayCashAccountId}
        cashAccounts={cashAccounts}
        payTargetId={payTargetId}
        markPaidMutation={markPaidMutation}
      />

      {/* Fix Accounting Dialog — generate missing voucher for old PAID payrolls */}
      <PayrollPaymentDialogsSection3
        fixAcctOpen={fixAcctOpen}
        setFixAcctOpen={setFixAcctOpen}
        setFixAcctTargetId={setFixAcctTargetId}
        fixAcctCashId={fixAcctCashId}
        setFixAcctCashId={setFixAcctCashId}
        cashAccounts={cashAccounts}
        fixAcctTargetId={fixAcctTargetId}
        fixAcctMutation={fixAcctMutation}
      />

      {/* Bulk Pay Dialog */}
      <Dialog open={bulkPayOpen} onOpenChange={setBulkPayOpen}>
        <DialogContent data-testid="dialog-bulk-pay">
          <DialogHeader>
            <DialogTitle>Pay {selectedIds.size} Records</DialogTitle>
            <DialogDescription>
              Select the payment date and cash or bank account for this bulk payment. This settles the payroll liability
              for all selected workers.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Payment Date</Label>
              <Input
                type="date"
                value={bulkPaymentDate}
                onChange={(e) => setBulkPaymentDate(e.target.value)}
                data-testid="input-bulk-payment-date"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Cash / Bank Account</Label>
              <Select value={bulkCashAccountId} onValueChange={setBulkCashAccountId}>
                <SelectTrigger data-testid="select-bulk-cash-account">
                  <SelectValue placeholder="Select account" />
                </SelectTrigger>
                <SelectContent>
                  {cashAccounts?.map((a) => (
                    <SelectItem key={a.id} value={String(a.id)}>
                      {a.name} ({a.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkPayOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => bulkMarkPaidMutation.mutate({ cashId: bulkCashAccountId, paymentDate: bulkPaymentDate })}
              disabled={bulkMarkPaidMutation.isPending || !bulkPaymentDate}
              data-testid="button-confirm-bulk-pay"
            >
              {bulkMarkPaidMutation.isPending ? "Processing..." : "Confirm Payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Post-payment: Print Summary Dialog */}
      <Dialog open={printSummaryOpen} onOpenChange={setPrintSummaryOpen}>
        <DialogContent data-testid="dialog-print-summary">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-green-500" />
              Payment Recorded
            </DialogTitle>
            <DialogDescription>
              {paidPayrollIds.length} worker{paidPayrollIds.length !== 1 ? "s" : ""} marked as paid. You can print a
              compact payment summary PDF.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPrintSummaryOpen(false)}>
              Close
            </Button>
            <Button onClick={printSummaryPDF} data-testid="button-print-summary">
              <Printer className="h-4 w-4 mr-2" />
              Print Summary PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Undo Confirmation */}
      {(() => {
        const undoTarget = undoTargetId ? (payrolls || []).find((p) => p.id === undoTargetId) : null;
        const isPaid = undoTarget?.status === "PAID";
        return (
          <Dialog open={undoTargetId !== null} onOpenChange={(open) => !open && setUndoTargetId(null)}>
            <DialogContent data-testid="dialog-undo">
              <DialogHeader>
                <DialogTitle>Undo Payroll</DialogTitle>
                <DialogDescription>
                  {isPaid
                    ? "This will revert the payroll back to Draft, remove the payment record, and delete all related accounting entries. Advance deductions will also be restored."
                    : "This will delete the draft payroll and restore any advance deductions made at generation time."}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setUndoTargetId(null)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => undoTargetId && undoMutation.mutate(undoTargetId)}
                  disabled={undoMutation.isPending}
                  data-testid="button-confirm-undo"
                >
                  {undoMutation.isPending ? "Undoing..." : "Undo"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        );
      })()}

      {/* Batch Delete Confirmation */}
      <Dialog open={deleteBatchGroup !== null} onOpenChange={(open) => !open && setDeleteBatchGroup(null)}>
        <DialogContent data-testid="dialog-delete-batch">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-destructive" />
              Delete Entire Batch
            </DialogTitle>
            <DialogDescription>
              This will reverse all {deleteBatchGroup?.records.length} payroll record
              {deleteBatchGroup?.records.length !== 1 ? "s" : ""} for{" "}
              <strong>
                {deleteBatchGroup
                  ? `${fmtDate(deleteBatchGroup.periodStart, (d) => d.toString())} – ${fmtDate(deleteBatchGroup.periodEnd, (d) => d.toString())}`
                  : ""}
              </strong>
              . All payments will be undone, accounting entries deleted, and advance deductions restored.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteBatchGroup(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteBatchGroup && batchDeleteMutation.mutate(deleteBatchGroup)}
              disabled={batchDeleteMutation.isPending}
              data-testid="button-confirm-delete-batch"
            >
              {batchDeleteMutation.isPending ? "Deleting..." : "Delete Batch"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={deleteTargetId !== null} onOpenChange={(open) => !open && setDeleteTargetId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Payroll and Reverse Accounting</DialogTitle>
            <DialogDescription>
              This will reverse any posted payroll payment and associated journal entries, remove the payroll record,
              and restore its advance deductions. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTargetId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteTargetId && deleteMutation.mutate(deleteTargetId)}
              disabled={deleteMutation.isPending}
              data-testid="button-confirm-delete"
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Repair Ledger Dialog */}
      <PayrollPaymentDialogsSection4
        repairOpen={repairOpen}
        setRepairOpen={setRepairOpen}
        repairResult={repairResult}
        repairMutation={repairMutation}
      />
    </>
  );
}
