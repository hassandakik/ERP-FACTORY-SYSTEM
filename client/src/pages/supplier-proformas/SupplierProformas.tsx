import type { Dispatch, SetStateAction } from "react";
import { HiddenFileInput } from "@/components/ui/hidden-file-input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Download } from "lucide-react";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { PageHeader } from "@/components/PageHeader";
import { calculateLineTotal, parseFiniteNumber } from "./useSupplierProformasData";
import { useSupplierProformasState } from "./useSupplierProformasState";
import { SupplierProformasDialogSection, SupplierProformasSection } from "./SupplierProformasSection";
import { SupplierProformaDetailCard } from "./SupplierProformaDetailCard";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierProformasCatalog } from "@/i18n/catalog/supplier-proformas";

/** Confirms deleting one proforma. */
function DeleteProformaDialog({
  pendingDelete,
  setPendingDelete,
}: {
  pendingDelete: (() => void) | null;
  setPendingDelete: Dispatch<SetStateAction<(() => void) | null>>;
}) {
  return (
    <DeleteConfirmDialog
      open={!!pendingDelete}
      onOpenChange={(o) => {
        if (!o) setPendingDelete(null);
      }}
      onConfirm={() => {
        pendingDelete?.();
        setPendingDelete(null);
      }}
    />
  );
}

export default function SupplierProformas() {
  const { t, tNode } = useModuleTranslation(supplierProformasCatalog);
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
  } = useSupplierProformasState();

  if (isLoading) {
    return (
      <div className="p-6">
        <Skeleton className="h-10 w-64 mb-4" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  const lines = selectedProforma?.lines || [];
  const totalQty = lines.reduce((total, line) => total + parseFiniteNumber(line.qty), 0);
  const totalAmount = lines.reduce((total, line) => total + calculateLineTotal(line.qty, line.pricePerBale), 0);

  return (
    <div className="flex flex-col h-full overflow-y-auto sm:p-4 lg:p-6">
      <HiddenFileInput
        aria-label={t("supplier-proformas.importExcel")}
        ref={fileInputRef}
        accept=".xlsx,.csv"
        onChange={handleFileImport}
      />

      <PageHeader
        title={t("supplier-proformas.supplierProformas")}
        onBack={handleBack}
        meta={<span>{tNode("supplier-proformas.manageProformasForSupplier", { supplierId })}</span>}
      >
        <Button variant="outline" onClick={voidAsync(downloadTemplate)} data-testid="button-download-template">
          <Download className="me-2 h-4 w-4" />
          {t("supplier-proformas.downloadTemplate")}
        </Button>
        {recordChanges.allowed && (
          <Button onClick={() => setShowCreateDialog(true)} data-testid="button-create-proforma">
            <Plus className="me-2 h-4 w-4" />
            {t("supplier-proformas.newProforma")}
          </Button>
        )}
      </PageHeader>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <SupplierProformasSection
          isError={isError}
          refetch={refetch}
          commitRename={commitRename}
          deleteMutation={deleteMutation}
          destinationLabel={destinationLabel}
          destinations={destinations}
          filterDestinationId={filterDestinationId}
          ownerCompanyId={ownerCompanyId}
          proformas={proformas}
          recordChanges={recordChanges}
          renameInputRef={renameInputRef}
          renameValue={renameValue}
          renamingId={renamingId}
          selectedProformaId={selectedProformaId}
          setFilterDestinationId={setFilterDestinationId}
          setPendingDelete={setPendingDelete}
          setRenameValue={setRenameValue}
          setSelectedProformaId={setSelectedProformaId}
          starMutation={starMutation}
          startRename={startRename}
        />

        <SupplierProformaDetailCard
          selectedProformaId={selectedProformaId}
          selectedProforma={selectedProforma}
          lines={lines}
          recordChanges={recordChanges}
          setImportTarget={setImportTarget}
          fileInputRef={fileInputRef}
          exportProformaExcel={exportProformaExcel}
          setAddingLine={setAddingLine}
          addingLine={addingLine}
          addLineMutation={addLineMutation}
          newLine={newLine}
          setNewLine={setNewLine}
          editingLineId={editingLineId}
          editLineData={editLineData}
          setEditLineData={setEditLineData}
          updateLineMutation={updateLineMutation}
          setEditingLineId={setEditingLineId}
          startEdit={startEdit}
          setPendingDelete={setPendingDelete}
          deleteLineMutation={deleteLineMutation}
          totalQty={totalQty}
          totalAmount={totalAmount}
        />
      </div>

      <DeleteProformaDialog pendingDelete={pendingDelete} setPendingDelete={setPendingDelete} />

      <SupplierProformasDialogSection
        createDestinationId={createDestinationId}
        createMutation={createMutation}
        createNotes={createNotes}
        createRef={createRef}
        destinations={destinations}
        ownerCompanyId={ownerCompanyId}
        setCreateDestinationId={setCreateDestinationId}
        setCreateNotes={setCreateNotes}
        setCreateRef={setCreateRef}
        setShowCreateDialog={setShowCreateDialog}
        showCreateDialog={showCreateDialog}
      />
    </div>
  );
}
