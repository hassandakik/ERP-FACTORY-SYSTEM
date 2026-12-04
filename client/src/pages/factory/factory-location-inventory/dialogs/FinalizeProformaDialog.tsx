/**
 * FinalizeProformaDialog — extracted from FactoryLocationInventory.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useFactoryLocationInventory } from "../../FactoryLocationInventoryModel";

type FactoryLocationInventoryModel = ReturnType<typeof useFactoryLocationInventory>;
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FileText, X, Check } from "lucide-react";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { FinalizeProformaCustomerPicker } from "./FinalizeProformaCustomerPicker";

export function FinalizeProformaDialog({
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
}: {
  bulkCreateMutation: FactoryLocationInventoryModel["bulkCreateMutation"];
  createCustomerMutation: FactoryLocationInventoryModel["createCustomerMutation"];
  customerSearch: FactoryLocationInventoryModel["customerSearch"];
  editingProformaId: FactoryLocationInventoryModel["editingProformaId"];
  filteredCustomers: FactoryLocationInventoryModel["filteredCustomers"];
  finalizeOpen: FactoryLocationInventoryModel["finalizeOpen"];
  formatAmount: FactoryLocationInventoryModel["formatAmount"];
  grandTotal: FactoryLocationInventoryModel["grandTotal"];
  handleCloseFinalizeDialog: FactoryLocationInventoryModel["handleCloseFinalizeDialog"];
  handleExportExcel: FactoryLocationInventoryModel["handleExportExcel"];
  handleExportPdf: FactoryLocationInventoryModel["handleExportPdf"];
  handleSaveProforma: FactoryLocationInventoryModel["handleSaveProforma"];
  newCustomerName: FactoryLocationInventoryModel["newCustomerName"];
  proformaName: FactoryLocationInventoryModel["proformaName"];
  proformaDestination: FactoryLocationInventoryModel["proformaDestination"];
  setProformaDestination: FactoryLocationInventoryModel["setProformaDestination"];
  removeFromFinalize: FactoryLocationInventoryModel["removeFromFinalize"];
  replaceLinesMutation: FactoryLocationInventoryModel["replaceLinesMutation"];
  savedProformaId: FactoryLocationInventoryModel["savedProformaId"];
  selectedCustomerId: FactoryLocationInventoryModel["selectedCustomerId"];
  selectedItems: FactoryLocationInventoryModel["selectedItems"];
  setCustomerSearch: FactoryLocationInventoryModel["setCustomerSearch"];
  setNewCustomerName: FactoryLocationInventoryModel["setNewCustomerName"];
  setProformaName: FactoryLocationInventoryModel["setProformaName"];
  setSelectedCustomerId: FactoryLocationInventoryModel["setSelectedCustomerId"];
  setShowCreateCustomer: FactoryLocationInventoryModel["setShowCreateCustomer"];
  showCreateCustomer: FactoryLocationInventoryModel["showCreateCustomer"];
  totalSelectedBales: FactoryLocationInventoryModel["totalSelectedBales"];
  updateFinalizePrice: FactoryLocationInventoryModel["updateFinalizePrice"];
  updateFinalizeQty: FactoryLocationInventoryModel["updateFinalizeQty"];
}) {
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
            {savedProformaId ? "Proforma Saved" : "Finalize Proforma"}
          </DialogTitle>
        </DialogHeader>

        {!savedProformaId ? (
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-1 block">Proforma Name</label>
              <Input
                placeholder="e.g. March 2026 Order"
                value={proformaName}
                onChange={(e) => setProformaName(e.target.value)}
                data-testid="input-proforma-name"
              />
            </div>

            {!editingProformaId ? (
              <div>
                <label className="text-sm font-medium mb-1 block">
                  Destination <span className="text-destructive">*</span>
                </label>
                <Input
                  value={proformaDestination}
                  onChange={(e) => setProformaDestination(e.target.value)}
                  placeholder="e.g. L'SHI, MALI, KINSHASA"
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
                Destination: {proformaDestination || "Not linked"}. To assign or change it, use Edit Proforma in
                Invoicing.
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
                Items ({selectedItems.length} selected, {totalSelectedBales} bales)
              </label>
              <div className="rounded-md border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Article</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead className="text-right w-[100px]">Qty</TableHead>
                      <TableHead className="text-right w-[120px]">Price/Bale</TableHead>
                      <TableHead className="text-right w-[120px]">Total</TableHead>
                      <TableHead className="w-[40px]">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedItems.map((item) => {
                      const lineTotal = item.selectedQty * parseFloat(item.pricePerBale || "0");
                      return (
                        <TableRow key={item.productId} data-testid={`row-finalize-item-${item.productId}`}>
                          <TableCell className="font-mono text-xs">{item.articleCode}</TableCell>
                          <TableCell className="text-sm">{item.productName}</TableCell>
                          <TableCell className="text-right">
                            <Input
                              type="number"
                              value={item.selectedQty}
                              onChange={(e) => updateFinalizeQty(item.productId, e.target.value)}
                              className="w-[80px] text-right ml-auto"
                              min={1}
                              aria-label="Qty"
                              data-testid={`input-finalize-qty-${item.productId}`}
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <Input
                              type="number"
                              value={item.pricePerBale}
                              onChange={(e) => updateFinalizePrice(item.productId, e.target.value)}
                              className="w-[100px] text-right ml-auto"
                              step="0.01"
                              aria-label="Price/Bale"
                              data-testid={`input-finalize-price-${item.productId}`}
                            />
                          </TableCell>
                          <TableCell className="text-right font-mono text-sm">{formatAmount(lineTotal)}</TableCell>
                          <TableCell>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => removeFromFinalize(item.productId)}
                              aria-label="Remove"
                              data-testid={`button-remove-finalize-${item.productId}`}
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                    <TableRow className="bg-muted/50 font-bold">
                      <TableCell colSpan={2}>Grand Total</TableCell>
                      <TableCell className="text-right font-mono">{totalSelectedBales}</TableCell>
                      <TableCell></TableCell>
                      <TableCell className="text-right font-mono">{formatAmount(grandTotal)}</TableCell>
                      <TableCell></TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button variant="outline" onClick={handleCloseFinalizeDialog} data-testid="button-cancel-finalize">
                Cancel
              </Button>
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
                <FileText className="h-4 w-4 mr-1" />
                {bulkCreateMutation.isPending || replaceLinesMutation.isPending
                  ? "Saving..."
                  : editingProformaId
                    ? "Update Proforma"
                    : "Save Proforma"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-center py-4">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-green-100 dark:bg-green-900 mb-3">
                <Check className="h-6 w-6 text-green-600 dark:text-green-300" />
              </div>
              <p className="text-sm text-muted-foreground">
                Proforma "{proformaName}" saved with {selectedItems.length} items, {totalSelectedBales} bales.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3">
              <ReportExportMenu
                options={[
                  {
                    id: "excel",
                    kind: "excel",
                    label: "Export Excel",
                    onSelect: handleExportExcel,
                    testId: "button-export-excel",
                  },
                  {
                    id: "pdf",
                    kind: "pdf",
                    label: "Export PDF",
                    onSelect: handleExportPdf,
                    testId: "button-export-pdf",
                  },
                ]}
                data-testid="button-export-proforma"
              />
            </div>
            <div className="flex justify-center pt-2">
              <Button onClick={handleCloseFinalizeDialog} data-testid="button-done-proforma">
                Done
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
