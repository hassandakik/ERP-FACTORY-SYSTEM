import { FinalizeProformaSaved } from "./FinalizeProformaSaved";
import { FinalizeProformaItems, type FactoryLocationInventoryModel } from "./FinalizeProformaItems";
/**
 * FinalizeProformaDialog — extracted from FactoryLocationInventory.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FileText } from "lucide-react";
import { FinalizeProformaCustomerPicker } from "./FinalizeProformaCustomerPicker";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

/** `chosenItems` is every ticked line, so one whose quantity is being retyped stays in the table. */
export function FinalizeProformaDialog({
  proforma,
  chosenItems,
}: {
  proforma: FactoryLocationInventoryModel;
  chosenItems: FactoryLocationInventoryModel["selectedItems"];
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const {
    bulkCreateMutation,
    createCustomerMutation,
    customerSearch,
    editingProformaId,
    filteredCustomers,
    finalizeOpen,
    formatAmount,
    grandTotal,
    handleCloseFinalizeDialog,
    handleExportExcel,
    handleExportPdf,
    handleSaveProforma,
    newCustomerName,
    proformaName,
    proformaDestination,
    setProformaDestination,
    removeFromFinalize,
    replaceLinesMutation,
    savedProformaId,
    selectedCustomerId,
    selectedItems,
    setCustomerSearch,
    setNewCustomerName,
    setProformaName,
    setSelectedCustomerId,
    setShowCreateCustomer,
    showCreateCustomer,
    totalSelectedBales,
    updateFinalizePrice,
    updateFinalizeQty,
  } = proforma;
  const renderFileText = () => (
    <Button
      onClick={handleSaveProforma}
      disabled={
        !selectedCustomerId ||
        !proformaName.trim() ||
        (!editingProformaId && !proformaDestination.trim()) ||
        selectedItems.length === 0 ||
        bulkCreateMutation.isPending ||
        replaceLinesMutation.isPending
      }
      data-testid="button-save-proforma"
    >
      <FileText className="h-4 w-4 me-1" />
      {bulkCreateMutation.isPending || replaceLinesMutation.isPending
        ? t("factory-stock.saving2")
        : editingProformaId
          ? t("factory-stock.updateProforma")
          : t("factory-stock.saveProforma")}
    </Button>
  );
  return (
    <Dialog
      open={finalizeOpen}
      onOpenChange={(open) => {
        if (!open) handleCloseFinalizeDialog();
      }}
    >
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle data-testid="text-finalize-title">
            {savedProformaId ? t("factory-stock.proformaSaved") : t("factory-stock.finalizeProforma")}
          </DialogTitle>
        </DialogHeader>

        {!savedProformaId ? (
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-1 block">{t("factory-stock.proformaName")}</label>
              <Input
                placeholder={t("factory-stock.eGMarch2026")}
                value={proformaName}
                onChange={(e) => setProformaName(e.target.value)}
                data-testid="input-proforma-name"
              />
            </div>

            {!editingProformaId ? (
              <div>
                <label className="text-sm font-medium mb-1 block">
                  {t("factory-stock.destination")} <span className="text-destructive">*</span>
                </label>
                <Input
                  value={proformaDestination}
                  onChange={(e) => setProformaDestination(e.target.value)}
                  placeholder={t("factory-stock.eGLShi")}
                  list="location-proforma-destinations"
                />
                <datalist id="location-proforma-destinations">
                  <option value="L'SHI" />
                  <option value="MALI" />
                  <option value="KINSHASA" />
                </datalist>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {tNode("factory-stock.destinationToAssignOr", {
                  proformaDestination: proformaDestination || t("factory-stock.notLinked"),
                })}
              </p>
            )}
            <FinalizeProformaCustomerPicker
              showCreateCustomer={showCreateCustomer}
              newCustomerName={newCustomerName}
              setNewCustomerName={setNewCustomerName}
              createCustomerMutation={createCustomerMutation}
              setShowCreateCustomer={setShowCreateCustomer}
              customerSearch={customerSearch}
              setCustomerSearch={setCustomerSearch}
              filteredCustomers={filteredCustomers}
              selectedCustomerId={selectedCustomerId}
              setSelectedCustomerId={setSelectedCustomerId}
            />

            <div>
              <label className="text-sm font-medium mb-2 block">
                {tNode("factory-stock.itemsSelectedBales", { count: selectedItems.length, totalSelectedBales })}
              </label>
              <FinalizeProformaItems
                chosenItems={chosenItems}
                updateFinalizeQty={updateFinalizeQty}
                updateFinalizePrice={updateFinalizePrice}
                formatAmount={formatAmount}
                removeFromFinalize={removeFromFinalize}
                totalSelectedBales={totalSelectedBales}
                grandTotal={grandTotal}
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <Button variant="outline" onClick={handleCloseFinalizeDialog} data-testid="button-cancel-finalize">
                {t("factory-stock.cancel")}
              </Button>
              {renderFileText()}
            </div>
          </div>
        ) : (
          <FinalizeProformaSaved
            proformaName={proformaName}
            selectedItems={selectedItems}
            totalSelectedBales={totalSelectedBales}
            handleExportExcel={handleExportExcel}
            handleExportPdf={handleExportPdf}
            handleCloseFinalizeDialog={handleCloseFinalizeDialog}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
