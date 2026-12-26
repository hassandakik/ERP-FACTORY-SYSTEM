// Extracted from ./SupplierProformas.tsx to keep that module under the source-size cap.
import { TableCell, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Save, X } from "lucide-react";
import { calculateLineTotal, useSupplierProformasData } from "./useSupplierProformasData";
import { useSupplierProformasImportExport } from "./useSupplierProformasImportExport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierProformasCatalog } from "@/i18n/catalog/supplier-proformas";

export function useSupplierProformasState() {
  const {
    isError,
    refetch,
    addLineMutation,
    addingLine,
    commitRename,
    createDestinationId,
    createMutation,
    createNotes,
    createRef,
    deleteLineMutation,
    deleteMutation,
    destinationLabel,
    destinations,
    editLineData,
    editingLineId,
    fileInputRef,
    filterDestinationId,
    handleBack,
    importTarget,
    isLoading,
    newLine,
    ownerCompanyId,
    pendingDelete,
    proformas,
    recordChanges,
    renameInputRef,
    renameValue,
    renamingId,
    selectedProforma,
    selectedProformaId,
    setAddingLine,
    setCreateDestinationId,
    setCreateNotes,
    setCreateRef,
    setEditLineData,
    setEditingLineId,
    setFilterDestinationId,
    setImportTarget,
    setNewLine,
    setPendingDelete,
    setRenameValue,
    setSelectedProformaId,
    setShowCreateDialog,
    showCreateDialog,
    starMutation,
    startRename,
    supplierId,
    toast,
    updateLineMutation,
  } = useSupplierProformasData();
  const { downloadTemplate, exportProformaExcel, handleFileImport, startEdit } = useSupplierProformasImportExport({
    importTarget,
    selectedProformaId,
    setEditLineData,
    setEditingLineId,
    supplierId,
    toast,
  });
  return {
    isError,
    refetch,
    addLineMutation,
    addingLine,
    commitRename,
    createDestinationId,
    createMutation,
    createNotes,
    createRef,
    deleteLineMutation,
    deleteMutation,
    destinationLabel,
    destinations,
    downloadTemplate,
    editLineData,
    editingLineId,
    exportProformaExcel,
    fileInputRef,
    filterDestinationId,
    handleBack,
    handleFileImport,
    isLoading,
    newLine,
    ownerCompanyId,
    pendingDelete,
    proformas,
    recordChanges,
    renameInputRef,
    renameValue,
    renamingId,
    selectedProforma,
    selectedProformaId,
    setAddingLine,
    setCreateDestinationId,
    setCreateNotes,
    setCreateRef,
    setEditLineData,
    setEditingLineId,
    setFilterDestinationId,
    setImportTarget,
    setNewLine,
    setPendingDelete,
    setRenameValue,
    setSelectedProformaId,
    setShowCreateDialog,
    showCreateDialog,
    starMutation,
    startEdit,
    startRename,
    supplierId,
    updateLineMutation,
  };
}

/** Saves or drops the new line. */
function NewLineActions({
  addLineMutation,
  newLine,
  setAddingLine,
}: Pick<ReturnType<typeof useSupplierProformasState>, "addLineMutation" | "newLine" | "setAddingLine">) {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        aria-label={t("supplier-proformas.save")}
        size="icon"
        variant="ghost"
        onClick={() => addLineMutation.mutate(newLine)}
        disabled={addLineMutation.isPending}
        data-testid="button-save-new-line"
      >
        <Save className="h-3 w-3" />
      </Button>
      <Button
        aria-label={t("supplier-proformas.cancel")}
        size="icon"
        variant="ghost"
        onClick={() => setAddingLine(false)}
        data-testid="button-cancel-new-line"
      >
        <X className="h-3 w-3" />
      </Button>
    </div>
  );
}

export function SupplierProformasTableRowSection({
  addLineMutation,
  newLine,
  setAddingLine,
  setNewLine,
}: Pick<ReturnType<typeof useSupplierProformasState>, "addLineMutation" | "newLine" | "setAddingLine" | "setNewLine">) {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  const total = calculateLineTotal(newLine.qty, newLine.pricePerBale).toFixed(2);
  return (
    <TableRow>
      <TableCell>
        <Input
          aria-label={t("supplier-proformas.barcode")}
          value={newLine.barcode}
          onChange={(e) => setNewLine({ ...newLine, barcode: e.target.value })}
          placeholder={t("supplier-proformas.barcode")}
          className="h-8 text-xs"
          data-testid="input-new-barcode"
        />
      </TableCell>
      <TableCell>
        <Input
          aria-label={t("supplier-proformas.itemName")}
          value={newLine.itemName}
          onChange={(e) => setNewLine({ ...newLine, itemName: e.target.value })}
          placeholder={t("supplier-proformas.itemName")}
          className="h-8 text-xs"
          data-testid="input-new-itemname"
        />
      </TableCell>
      <TableCell>
        <NumericInput
          aria-label={t("supplier-proformas.qty")}
          value={newLine.qty}
          onChange={(e) => setNewLine({ ...newLine, qty: e.target.value })}
          className="h-8 text-xs w-16 text-end"
          data-testid="input-new-qty"
        />
      </TableCell>
      <TableCell>
        <NumericInput
          step="0.01"
          aria-label="Price/Bale"
          value={newLine.pricePerBale}
          onChange={(e) => setNewLine({ ...newLine, pricePerBale: e.target.value })}
          className="h-8 text-xs w-20 text-end"
          data-testid="input-new-price"
        />
      </TableCell>
      <TableCell className="text-end font-mono">{total}</TableCell>
      <TableCell className="text-end">
        <NewLineActions addLineMutation={addLineMutation} newLine={newLine} setAddingLine={setAddingLine} />
      </TableCell>
    </TableRow>
  );
}
