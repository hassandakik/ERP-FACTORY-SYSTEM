import { formatDate } from "@/lib/format";
import { CheckCircle2, Trash2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormAccountField } from "@/components/form-dialog/FormAccountField";

export function PayrollPaymentDialogs({ payroll }: { payroll: FactoryPayrollState }) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const {
    payOpen,
    setPayOpen,
    payTargetId,
    setPayTargetId,
    payPaymentDate,
    setPayPaymentDate,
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
      <BulkPayDialog payroll={payroll} />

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

function BulkPayDialog({ payroll }: { payroll: FactoryPayrollState }) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const { bulkPaymentDate, bulkCashAccountId, bulkMarkPaidMutation, cashAccounts } = payroll;
  const form = useLinkedDialogForm({ paymentDate: bulkPaymentDate, cashId: bulkCashAccountId });
  return (
    <FormDialog
      open={payroll.bulkPayOpen}
      onOpenChange={payroll.setBulkPayOpen}
      form={form}
      title={tNode("factory-payroll.payRecords", { size: payroll.selectedIds.size })}
      description={t("factory-payroll.selectThePaymentDate2")}
      onSubmit={() => bulkMarkPaidMutation.mutate({ cashId: bulkCashAccountId, paymentDate: bulkPaymentDate })}
      submit={{
        disabled: !bulkPaymentDate,
        label: t("factory-payroll.confirmPayment"),
        pendingLabel: t("factory-payroll.processing"),
        testId: "button-confirm-bulk-pay",
      }}
      pending={bulkMarkPaidMutation.isPending}
      cancel={{ label: t("factory-payroll.cancel") }}
      otherErrors="caller"
      contentTestId="dialog-bulk-pay"
    >
      <FormTextField
        control={form.control}
        name="paymentDate"
        label={t("factory-payroll.paymentDate")}
        onValueChange={payroll.setBulkPaymentDate}
        inputProps={{ type: "date" }}
        testId="input-bulk-payment-date"
      />
      <FormAccountField
        control={form.control}
        name="cashId"
        label={t("factory-payroll.cashBankAccount")}
        options={(cashAccounts ?? []).map((a) => ({ value: String(a.id), name: a.name }))}
        onValueChange={payroll.setBulkCashAccountId}
        placeholder={t("factory-payroll.selectAccount")}
        testId="select-bulk-cash-account"
      />
    </FormDialog>
  );
}
