import { FinalizeProformaSaved } from "./FinalizeProformaSaved";
import { FinalizeProformaItems, type FactoryLocationInventoryModel } from "./FinalizeProformaItems";
/**
 * FinalizeProformaDialog — extracted from FactoryLocationInventory.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */

import { FileText } from "lucide-react";
import { FinalizeProformaCustomerPicker } from "./FinalizeProformaCustomerPicker";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

/** A proforma needs a customer, a name, items, and a destination when it is new. */
function isIncomplete(proforma: FactoryLocationInventoryModel): boolean {
  return (
    !proforma.selectedCustomerId ||
    !proforma.proformaName.trim() ||
    (!proforma.editingProformaId && !proforma.proformaDestination.trim()) ||
    proforma.selectedItems.length === 0
  );
}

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
  const form = useLinkedDialogForm({ proformaName, proformaDestination });
  return (
    <FormDialog
      open={finalizeOpen}
      onOpenChange={(open) => {
        if (!open) handleCloseFinalizeDialog();
      }}
      form={form}
      title={
        <span data-testid="text-finalize-title">
          {savedProformaId ? t("factory-stock.proformaSaved") : t("factory-stock.finalizeProforma")}
        </span>
      }
      onSubmit={handleSaveProforma}
      submitKey="none"
      submit={{
        disabled: isIncomplete(proforma),
        label: (
          <>
            <FileText className="h-4 w-4 me-1" />
            {editingProformaId ? t("factory-stock.updateProforma") : t("factory-stock.saveProforma")}
          </>
        ),
        pendingLabel: t("factory-stock.saving2"),
        hidden: !!savedProformaId,
        testId: "button-save-proforma",
      }}
      pending={bulkCreateMutation.isPending || replaceLinesMutation.isPending}
      cancel={{ label: t("factory-stock.cancel"), hidden: !!savedProformaId, testId: "button-cancel-finalize" }}
      otherErrors="caller"
      contentClassName="max-w-3xl max-h-[90vh] overflow-y-auto"
    >
      {!savedProformaId ? (
        <>
          <FormTextField
            control={form.control}
            name="proformaName"
            label={t("factory-stock.proformaName")}
            onValueChange={setProformaName}
            inputProps={{ placeholder: t("factory-stock.eGMarch2026") }}
            testId="input-proforma-name"
          />

          {!editingProformaId ? (
            <div>
              <FormTextField
                control={form.control}
                name="proformaDestination"
                label={t("factory-stock.destination")}
                required
                onValueChange={setProformaDestination}
                inputProps={{ placeholder: t("factory-stock.eGLShi"), list: "location-proforma-destinations" }}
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
        </>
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
    </FormDialog>
  );
}
