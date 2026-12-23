import { ConfirmDialog } from "@/components/ConfirmDialog";

import { FactoryProformasHeader } from "../factoryproformas/FactoryProformasHeader";
import { RenameProformaDialog } from "./dialogs/RenameProformaDialog";
import { TransferProformaDialog } from "./dialogs/TransferProformaDialog";
import { AddPriceLineDialog } from "./dialogs/AddPriceLineDialog";
import { EditPriceLineDialog } from "./dialogs/EditPriceLineDialog";
import { CreatePendingLoadingDialog } from "./dialogs/CreatePendingLoadingDialog";
import { ImportProformaExcelDialog } from "./dialogs/ImportProformaExcelDialog";
import { CreateProformaDialog } from "./dialogs/CreateProformaDialog";
import { AssignProformaDestinationDialog } from "./dialogs/AssignProformaDestinationDialog";
import { useFactoryProformasState } from "./useFactoryProformasState";
import { FactoryProformasContent } from "./FactoryProformasContent";
export default function FactoryProformas() {
  const {
    model,
    recordChanges,
    customerId,
    proformas,
    proformasLoading,
    customersLoading,
    setExpandedProformaIds,
    customers,
    proformaSearch,
    showInactive,
    expandedProformaIds,
    setShowInactive,
    expandedProformaStateById,
    navigate,
    setPendingDelete,
    pendingDelete,
    openAddLineFor,
    beginInlineQtyEdit,
    beginRename,
    beginAssignDestination,
    beginTransfer,
  } = useFactoryProformasState();

  return (
    <div className="flex h-full flex-col bg-blue-500/[0.035] dark:bg-blue-600/[0.08]">
      <FactoryProformasHeader
        canCreate={!recordChanges.isCreateOnly}
        customerId={customerId}
        proformas={proformas}
        proformasLoading={proformasLoading}
        hideProformaPrice={model.hideProformaPrice}
        formatAmount={model.formatAmount}
        setExcelImportName={model.setExcelImportName}
        setExcelImportLines={model.setExcelImportLines}
        setExcelImportErrors={model.setExcelImportErrors}
        setIsExcelImportOpen={model.setIsExcelImportOpen}
        setIsCreateOpen={model.setIsCreateOpen}
        customersLoading={customersLoading}
        selectedCustomerId={model.selectedCustomerId}
        setSelectedCustomerId={model.setSelectedCustomerId}
        setExpandedProformaIds={setExpandedProformaIds}
        setProformaSearch={model.setProformaSearch}
        customers={customers}
        proformaSearch={proformaSearch}
      />

      {/* ── Content area ─────────────────────────────────────────────────── */}
      <FactoryProformasContent
        beginAssignDestination={beginAssignDestination}
        beginInlineQtyEdit={beginInlineQtyEdit}
        beginRename={beginRename}
        beginTransfer={beginTransfer}
        customerId={customerId}
        customersLoading={customersLoading}
        expandedProformaIds={expandedProformaIds}
        expandedProformaStateById={expandedProformaStateById}
        model={model}
        navigate={navigate}
        openAddLineFor={openAddLineFor}
        proformas={proformas}
        proformaSearch={proformaSearch}
        proformasLoading={proformasLoading}
        recordChanges={recordChanges}
        setExpandedProformaIds={setExpandedProformaIds}
        setPendingDelete={setPendingDelete}
        setShowInactive={setShowInactive}
        showInactive={showInactive}
      />

      <CreateProformaDialog
        isCreateOpen={model.isCreateOpen}
        setIsCreateOpen={model.setIsCreateOpen}
        createProformaMutation={model.createProformaMutation}
        handleCreateProforma={model.handleCreateProforma}
      />

      <AssignProformaDestinationDialog
        destinationProforma={model.destinationProforma}
        setDestinationProforma={model.setDestinationProforma}
        destinationValue={model.destinationValue}
        assignDestinationMutation={model.assignDestinationMutation}
      />

      <RenameProformaDialog
        renameProformaMutation={model.renameProformaMutation}
        renamingProforma={model.renamingProforma}
        setRenamingProforma={model.setRenamingProforma}
      />

      {/* ── Transfer Proforma Dialog ────────────────────────────────────── */}
      <TransferProformaDialog
        customers={customers}
        setTransferProforma={model.setTransferProforma}
        setTransferTargetCustomerId={model.setTransferTargetCustomerId}
        transferProforma={model.transferProforma}
        transferProformaMutation={model.transferProformaMutation}
      />

      <AddPriceLineDialog
        addLineMode={model.addLineMode}
        addLineMutation={model.addLineMutation}
        allStockItems={model.allStockItems}
        catalogSearch={model.catalogSearch}
        catalogSelectedItem={model.catalogSelectedItem}
        handleAddLine={model.handleAddLine}
        isAddLineOpen={model.isAddLineOpen}
        newLine={model.newLine}
        priceListMap={model.priceListMap}
        setAddLineMode={model.setAddLineMode}
        setCatalogSearch={model.setCatalogSearch}
        setCatalogSelectedItem={model.setCatalogSelectedItem}
        setIsAddLineOpen={model.setIsAddLineOpen}
        setNewLine={model.setNewLine}
      />

      <EditPriceLineDialog
        editLineMutation={model.editLineMutation}
        editLineValues={model.editLineValues}
        editingLine={model.editingLine}
        handleEditLine={model.handleEditLine}
        setEditingLine={model.setEditingLine}
      />
      <CreatePendingLoadingDialog
        createLoadingLocationId={model.createLoadingLocationId}
        createLoadingMutation={model.createLoadingMutation}
        createLoadingProforma={model.createLoadingProforma}
        locations={model.locations}
        setCreateLoadingLocationId={model.setCreateLoadingLocationId}
        setCreateLoadingProforma={model.setCreateLoadingProforma}
      />

      {/* ── Excel Import Dialog ──────────────────────────────────────────── */}
      <ImportProformaExcelDialog
        bulkImportMutation={model.bulkImportMutation}
        customerId={customerId}
        customers={customers}
        downloadProformaTemplate={model.downloadProformaTemplate}
        excelFileInputRef={model.excelFileInputRef}
        excelImportErrors={model.excelImportErrors}
        excelImportLines={model.excelImportLines}
        excelImportLoading={model.excelImportLoading}
        excelImportName={model.excelImportName}
        excelImportDestination={model.excelImportDestination}
        setExcelImportDestination={model.setExcelImportDestination}
        handleExcelFile={model.handleExcelFile}
        isExcelImportOpen={model.isExcelImportOpen}
        setExcelImportErrors={model.setExcelImportErrors}
        setExcelImportLines={model.setExcelImportLines}
        setExcelImportName={model.setExcelImportName}
        setIsExcelImportOpen={model.setIsExcelImportOpen}
      />

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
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
    </div>
  );
}
