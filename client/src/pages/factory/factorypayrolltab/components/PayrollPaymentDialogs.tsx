import { formatDate } from "@/lib/format";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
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

import type { FactoryPayrollState } from "../useFactoryPayroll";
import { PayrollAttendanceDetailDialog } from "./PayrollAttendanceDetailDialog";
import { PayrollPayWorkerDialog } from "./PayrollPayWorkerDialog";
import { PayrollFixAccountingDialog } from "./PayrollFixAccountingDialog";
import { PayrollRepairLedgerDialog } from "./PayrollRepairLedgerDialog";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function PayrollPaymentDialogs({ payroll }: { payroll: FactoryPayrollState }) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const {
    payOpen,
    setPayOpen,
    payTargetId,
    setPayTargetId,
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
      <PayrollAttendanceDetailDialog attendanceDetail={attendanceDetail} setAttendanceDetail={setAttendanceDetail} />

      {/* Single Pay Dialog */}
      <PayrollPayWorkerDialog
        payOpen={payOpen}
        setPayOpen={setPayOpen}
        setPayTargetId={setPayTargetId}
        payPaymentDate={payPaymentDate}
        setPayPaymentDate={setPayPaymentDate}
        cashAccounts={cashAccounts}
        payTargetId={payTargetId}
        markPaidMutation={markPaidMutation}
      />

      {/* Fix Accounting Dialog — generate missing voucher for old PAID payrolls */}
      <PayrollFixAccountingDialog
        fixAcctOpen={fixAcctOpen}
        setFixAcctOpen={setFixAcctOpen}
        setFixAcctTargetId={setFixAcctTargetId}
        cashAccounts={cashAccounts}
        fixAcctCashId={fixAcctCashId}
        setFixAcctCashId={setFixAcctCashId}
        fixAcctTargetId={fixAcctTargetId}
        fixAcctMutation={fixAcctMutation}
      />

      {/* Bulk Pay Dialog */}
      <Dialog open={bulkPayOpen} onOpenChange={setBulkPayOpen}>
        <DialogContent data-testid="dialog-bulk-pay">
          <DialogHeader>
            <DialogTitle>{tNode("factory-payroll.payRecords", { size: selectedIds.size })}</DialogTitle>
            <DialogDescription>{t("factory-payroll.selectThePaymentDate2")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs" htmlFor="input-bulk-payment-date">
                {t("factory-payroll.paymentDate")}
              </Label>
              <Input
                id="input-bulk-payment-date"
                type="date"
                value={bulkPaymentDate}
                onChange={(e) => setBulkPaymentDate(e.target.value)}
                data-testid="input-bulk-payment-date"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("factory-payroll.cashBankAccount")}</Label>
              <UnifiedAccountPicker
                options={(cashAccounts ?? []).map((a) => ({ value: String(a.id), name: a.name }))}
                value={bulkCashAccountId}
                onChange={setBulkCashAccountId}
                placeholder={t("factory-payroll.selectAccount")}
                testId="select-bulk-cash-account"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkPayOpen(false)}>
              {t("factory-payroll.cancel")}
            </Button>
            <Button
              onClick={() => bulkMarkPaidMutation.mutate({ cashId: bulkCashAccountId, paymentDate: bulkPaymentDate })}
              disabled={bulkMarkPaidMutation.isPending || !bulkPaymentDate}
              data-testid="button-confirm-bulk-pay"
            >
              {bulkMarkPaidMutation.isPending ? t("factory-payroll.processing") : t("factory-payroll.confirmPayment")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Post-payment: Print Summary Dialog */}
      <Dialog open={printSummaryOpen} onOpenChange={setPrintSummaryOpen}>
        <DialogContent data-testid="dialog-print-summary">
          <DialogHeader>
            <PaymentSummaryTitle />
            <DialogDescription>
              {tNode("factory-payroll.workersMarkedAsPaid", { count: paidPayrollIds.length })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPrintSummaryOpen(false)}>
              {t("factory-payroll.close")}
            </Button>
            <Button onClick={voidAsync(printSummaryPDF)} data-testid="button-print-summary">
              <Printer className="h-4 w-4 me-2" />
              {t("factory-payroll.printSummaryPdf")}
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
                <DialogTitle>{t("factory-payroll.undoPayroll")}</DialogTitle>
                <DialogDescription>
                  {isPaid ? t("factory-payroll.thisWillRevertThe") : t("factory-payroll.thisWillDeleteThe")}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setUndoTargetId(null)}>
                  {t("factory-payroll.cancel")}
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => undoTargetId && undoMutation.mutate(undoTargetId)}
                  disabled={undoMutation.isPending}
                  data-testid="button-confirm-undo"
                >
                  {undoMutation.isPending ? t("factory-payroll.undoing") : t("factory-payroll.undo")}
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
              {t("factory-payroll.deleteEntireBatch")}
            </DialogTitle>
            <DialogDescription>
              {tNode("factory-payroll.thisWillReverseAll", {
                count: deleteBatchGroup?.records.length,
                value: (
                  <strong>
                    {deleteBatchGroup
                      ? `${formatDate(deleteBatchGroup.periodStart, { placeholder: "—" })} – ${formatDate(deleteBatchGroup.periodEnd, { placeholder: "—" })}`
                      : ""}
                  </strong>
                ),
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteBatchGroup(null)}>
              {t("factory-payroll.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteBatchGroup && batchDeleteMutation.mutate(deleteBatchGroup)}
              disabled={batchDeleteMutation.isPending}
              data-testid="button-confirm-delete-batch"
            >
              {batchDeleteMutation.isPending ? t("factory-payroll.deleting") : t("factory-payroll.deleteBatch")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={deleteTargetId !== null} onOpenChange={(open) => !open && setDeleteTargetId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("factory-payroll.deletePayrollAndReverse2")}</DialogTitle>
            <DialogDescription>{t("factory-payroll.thisWillReverseAny")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTargetId(null)}>
              {t("factory-payroll.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteTargetId && deleteMutation.mutate(deleteTargetId)}
              disabled={deleteMutation.isPending}
              data-testid="button-confirm-delete"
            >
              {deleteMutation.isPending ? t("factory-payroll.deleting") : t("factory-payroll.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Repair Ledger Dialog */}
      <PayrollRepairLedgerDialog
        repairOpen={repairOpen}
        setRepairOpen={setRepairOpen}
        repairResult={repairResult}
        repairMutation={repairMutation}
      />
    </>
  );
}

function PaymentSummaryTitle() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <DialogTitle className="flex items-center gap-2">
      <CheckCircle2 className="h-5 w-5 text-success-soft-foreground" />
      {t("factory-payroll.paymentRecorded")}
    </DialogTitle>
  );
}
