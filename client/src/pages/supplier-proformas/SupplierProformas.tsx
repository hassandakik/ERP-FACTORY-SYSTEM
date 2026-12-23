import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Download } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PageHeader } from "@/components/PageHeader";
import { calculateLineTotal, parseFiniteNumber } from "./useSupplierProformasData";
import { useSupplierProformasState } from "./useSupplierProformasState";
import { SupplierProformasDialogSection, SupplierProformasSection } from "./SupplierProformasSection";
import { SupplierProformaDetailCard } from "./SupplierProformaDetailCard";
import { voidAsync } from "@/lib/voidAsync";

export default function SupplierProformas() {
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
    setRenamingId,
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
      <input ref={fileInputRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={handleFileImport} />

      <PageHeader
        title="Supplier Proformas"
        onBack={handleBack}
        meta={<span>Manage proformas for supplier #{supplierId}</span>}
      >
        <Button variant="outline" onClick={voidAsync(downloadTemplate)} data-testid="button-download-template">
          <Download className="me-2 h-4 w-4" />
          Download template
        </Button>
        {recordChanges.allowed && (
          <Button onClick={() => setShowCreateDialog(true)} data-testid="button-create-proforma">
            <Plus className="me-2 h-4 w-4" />
            New Proforma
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
          setRenamingId={setRenamingId}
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

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(o) => {
          if (!o) setPendingDelete(null);
        }}
        onConfirm={() => {
          pendingDelete?.();
          setPendingDelete(null);
        }}
        title="ARE YOU SURE YOU WANT TO DELETE THIS?"
        description="This action cannot be undone."
        confirmText="Delete"
        tone="destructive"
      />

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
