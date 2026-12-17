// Extracted from ./FactoryPendingLoadings.tsx to keep that module under the source-size cap.
import { useFactoryPendingLoadingsData } from "./useFactoryPendingLoadingsData";
import { useFactoryPendingLoadingCardRenderer } from "./useFactoryPendingLoadingCardRenderer";

export function useFactoryPendingLoadingsState() {
  const {
    refetchLoads,
    loadsError,
    listComplete,
    columnRules,
    exportGroups,
    canStartLoading,
    cancelMutation,
    closeLinkDialog,
    collapsedCustomers,
    customerCount,
    customerFilter,
    customerNames,
    deleteTarget,
    dismissUndo,
    editingNoteId,
    editingNoteText,
    formatDate,
    formatDisplayDate,
    groups,
    handleConfirmDelete,
    handleConfirmLink,
    handleDelete,
    handleExport,
    handleOpenLink,
    handleUndo,
    isLoading,
    linkProformaMutation,
    linkTarget,
    loads,
    navigate,
    proformas,
    proformasLoading,
    queryClient,
    recordChanges,
    restoreMutation,
    saveNoteMutation,
    searchTerm,
    selectedProformaId,
    setCustomerFilter,
    setDeleteTarget,
    setEditingNoteId,
    setEditingNoteText,
    setSearchTerm,
    setSelectedProformaId,
    setSortOrder,
    sortOrder,
    toggleCustomer,
    totalBales,
    totalKg,
    undoItems,
    visibleLoads,
  } = useFactoryPendingLoadingsData();
  const { renderLoadCard } = useFactoryPendingLoadingCards({
    cancelMutation,
    editingNoteId,
    editingNoteText,
    formatDate,
    handleDelete,
    handleExport,
    handleOpenLink,
    navigate,
    recordChanges,
    saveNoteMutation,
    setEditingNoteId,
    setEditingNoteText,
  });
  const loadStatus = { refetchLoads, loadsError, listComplete, isLoading };
  return {
    ...loadStatus,
    columnRules,
    exportGroups,
    canStartLoading,
    closeLinkDialog,
    collapsedCustomers,
    customerCount,
    customerFilter,
    customerNames,
    deleteTarget,
    dismissUndo,
    formatDate,
    formatDisplayDate,
    groups,
    handleConfirmDelete,
    handleConfirmLink,
    handleUndo,
    linkProformaMutation,
    linkTarget,
    loads,
    navigate,
    proformas,
    proformasLoading,
    queryClient,
    renderLoadCard,
    restoreMutation,
    searchTerm,
    selectedProformaId,
    setCustomerFilter,
    setDeleteTarget,
    setSearchTerm,
    setSelectedProformaId,
    setSortOrder,
    sortOrder,
    toggleCustomer,
    totalBales,
    totalKg,
    undoItems,
    visibleLoads,
  };
}

function useFactoryPendingLoadingCards({
  cancelMutation,
  editingNoteId,
  editingNoteText,
  formatDate,
  handleDelete,
  handleExport,
  handleOpenLink,
  navigate,
  recordChanges,
  saveNoteMutation,
  setEditingNoteId,
  setEditingNoteText,
}: Pick<
  Awaited<ReturnType<typeof useFactoryPendingLoadingsData>>,
  | "cancelMutation"
  | "editingNoteId"
  | "editingNoteText"
  | "formatDate"
  | "handleDelete"
  | "handleExport"
  | "handleOpenLink"
  | "navigate"
  | "recordChanges"
  | "saveNoteMutation"
  | "setEditingNoteId"
  | "setEditingNoteText"
>) {
  const { renderLoadCard } = useFactoryPendingLoadingCardRenderer({
    cancelMutation,
    editingNoteId,
    editingNoteText,
    formatDate,
    handleDelete,
    handleExport,
    handleOpenLink,
    navigate,
    recordChanges,
    saveNoteMutation,
    setEditingNoteId,
    setEditingNoteText,
  });
  return { renderLoadCard };
}
