import { SupplierFormDialog } from "./SupplierFormDialog";
import { SupplierOtherDialogs } from "./SupplierOtherDialogs";
import { SupplierPaymentFxDialogs } from "./SupplierPaymentFxDialogs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Layers } from "lucide-react";
import type { SupplierDialogsProps } from "./SupplierDialogsTypes";
import { SupplierBulkFxDialogForm } from "./SupplierBulkFxDialogForm";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

export function SupplierDialogs({
  createOpen,
  setCreateOpen,
  editingSupplier,
  setEditingSupplier,
  formData,
  setFormData,
  formRole,
  setFormRole,
  allSuppliers,
  createSubAccountParentId,
  setCreateSubAccountParentId,
  createMutation,
  updateMutation,
  resetForm,
  paymentDialogSupplier,
  setPaymentDialogSupplier,
  paymentForm,
  ledgerAccounts,
  paymentMutation,
  fxConversionOpen,
  setFxConversionOpen,
  fxConversionForm,
  fxSourceType,
  fxConversionMutation,
  wrapAdminAction,
  bulkFxOpen,
  setBulkFxOpen,
  bulkFxBrokerName,
  bulkFxForm,
  setBulkFxForm,
  bulkFxPreview,
  setBulkFxPreview,
  bulkFxPreviewMutation,
  bulkFxMutation,
  formatNum,
  editObComm,
  setEditObComm,
  updateObCommissionMutation,
}: SupplierDialogsProps) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <>
      <SupplierFormDialog
        createOpen={createOpen}
        setCreateOpen={setCreateOpen}
        editingSupplier={editingSupplier}
        setEditingSupplier={setEditingSupplier}
        formData={formData}
        setFormData={setFormData}
        formRole={formRole}
        setFormRole={setFormRole}
        allSuppliers={allSuppliers}
        createSubAccountParentId={createSubAccountParentId}
        setCreateSubAccountParentId={setCreateSubAccountParentId}
        createMutation={createMutation}
        updateMutation={updateMutation}
        resetForm={resetForm}
        wrapAdminAction={wrapAdminAction}
      />

      <SupplierPaymentFxDialogs
        paymentDialogSupplier={paymentDialogSupplier}
        setPaymentDialogSupplier={setPaymentDialogSupplier}
        paymentForm={paymentForm}
        allSuppliers={allSuppliers}
        ledgerAccounts={ledgerAccounts}
        paymentMutation={paymentMutation}
        formatNum={formatNum}
        fxConversionOpen={fxConversionOpen}
        setFxConversionOpen={setFxConversionOpen}
        fxConversionForm={fxConversionForm}
        fxSourceType={fxSourceType}
        fxConversionMutation={fxConversionMutation}
        wrapAdminAction={wrapAdminAction}
      />

      <Dialog
        open={bulkFxOpen}
        onOpenChange={(open) => {
          if (!open) {
            setBulkFxOpen(false);
            setBulkFxPreview(null);
          }
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-blue-500" />
              {mtNode("factory-suppliers.bulkFxSettlement2", { bulkFxBrokerName })}
            </DialogTitle>
            <DialogDescription>
              {bulkFxPreview
                ? mt("factory-suppliers.reviewTheBreakdownBelow")
                : mt("factory-suppliers.enterATotalAmount")}
            </DialogDescription>
          </DialogHeader>

          {bulkFxPreview ? (
            <div className="space-y-4">
              <div className="rounded-md border p-3 space-y-2 bg-muted/40">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{mt("factory-suppliers.totalToSettle")}</span>
                  <span className="font-semibold tabular-nums">
                    {bulkFxForm.fromCurrencyCode}{" "}
                    {formatNumber(parseFloat(bulkFxPreview.totalAllocated), {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
                <UsdEquivalentSection bulkFxPreview={bulkFxPreview} />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  {mt("factory-suppliers.accountDeductions")}
                </p>
                <div className="rounded-md border divide-y text-sm max-h-64 overflow-y-auto">
                  {bulkFxPreview.transfers.map(
                    (t: {
                      supplierId: number;
                      supplierName: string;
                      overpayment?: string;
                      allocated: string;
                      toAmountUsd: string;
                    }) => {
                      const overpaid = parseFloat(t.overpayment || "0") > 0.01;
                      return (
                        <div key={t.supplierId} className="flex justify-between items-center px-3 py-2">
                          <div>
                            <div className="font-medium">{t.supplierName}</div>
                            {overpaid && (
                              <div className="text-xs text-warning-soft-foreground">
                                {mtNode("factory-suppliers.inclOverpaymentWillShow", {
                                  fromCurrencyCode: bulkFxForm.fromCurrencyCode,
                                  overpayment: formatNumber(parseFloat(t.overpayment || "0"), {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  }),
                                })}
                              </div>
                            )}
                          </div>
                          <div className="text-end space-y-0.5">
                            <div className="tabular-nums font-medium">
                              {bulkFxForm.fromCurrencyCode}{" "}
                              {formatNumber(parseFloat(t.allocated), {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              ≈ $
                              {formatNumber(parseFloat(t.toAmountUsd), {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}{" "}
                              USD
                            </div>
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>
              </div>
              <DialogFooter className="gap-2 flex-wrap">
                <Button variant="outline" onClick={() => setBulkFxPreview(null)} disabled={bulkFxMutation.isPending}>
                  {mt("factory-suppliers.backToEdit")}
                </Button>
                <Button
                  onClick={() =>
                    wrapAdminAction(
                      () => bulkFxMutation.mutate(undefined),
                      mt("factory-suppliers.recordBulkFxSettlement")
                    )
                  }
                  disabled={bulkFxMutation.isPending}
                  data-testid="button-bulk-fx-confirm"
                >
                  {bulkFxMutation.isPending
                    ? mt("factory-suppliers.recording")
                    : mt("factory-suppliers.confirmRecordSettlement")}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <SupplierBulkFxDialogForm
              bulkFxForm={bulkFxForm}
              setBulkFxForm={setBulkFxForm}
              setBulkFxOpen={setBulkFxOpen}
              bulkFxPreviewMutation={bulkFxPreviewMutation}
            />
          )}
        </DialogContent>
      </Dialog>

      <SupplierOtherDialogs
        editObComm={editObComm}
        setEditObComm={setEditObComm}
        updateObCommissionMutation={updateObCommissionMutation}
        wrapAdminAction={wrapAdminAction}
      />
    </>
  );
}

function UsdEquivalentSection({
  bulkFxPreview,
}: {
  bulkFxPreview: NonNullable<SupplierDialogsProps["bulkFxPreview"]>;
}) {
  const { t: mt } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="flex justify-between text-sm">
      <span className="text-muted-foreground">{mt("factory-suppliers.usdEquivalent")}</span>
      <span className="font-semibold tabular-nums text-success-soft-foreground">
        $
        {formatNumber(parseFloat(bulkFxPreview.totalUsd || "0"), {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}
      </span>
    </div>
  );
}
