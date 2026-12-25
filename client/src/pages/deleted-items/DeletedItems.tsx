import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { deletedItemsExportColumns } from "@/pages/deleted-items/deletedItemsExport";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Trash2, AlertTriangle, Loader2 } from "lucide-react";
import { typeLabels, useDeletedItemsState } from "./useDeletedItemsState";
import { DeletedItemsCardSection } from "./DeletedItemsCardSection";
import { DeletedItemsSheet } from "./DeletedItemsSheet";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { deletedItemsCatalog } from "@/i18n/catalog/deleted-items";

export default function DeletedItems() {
  const { t, tNode } = useModuleTranslation(deletedItemsCatalog);
  const {
    bulkDeleteMutation,
    confirmAction,
    confirmDialog,
    data,
    detailItem,
    entriesLoading,
    error,
    filterType,
    formatDisplayDate,
    handlePermanentDelete,
    handleRestore,
    isLoading,
    itemKey,
    items,
    permanentDeleteMutation,
    restoreMutation,
    selectedItems,
    setConfirmDialog,
    setDetailItem,
    setFilterType,
    setSelectedItems,
    setShowBulkDeleteDialog,
    showBulkDeleteDialog,
    toggleAll,
    toggleItem,
    voucherEntries,
  } = useDeletedItemsState();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-destructive">{t("deleted-items.failedLoadDeleted")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:p-4 md:space-y-6 md:p-6">
      <PageHeader
        title={<span data-testid="title-deleted-items">{t("deleted-items.deletedItems")}</span>}
        subtitle="View and manage deleted records. You can restore items or permanently delete them."
        icon={<Trash2 className="h-5 w-5" />}
      >
        <RowsExportMenu
          title={t("deleted-items.deletedItems")}
          rows={items}
          columns={deletedItemsExportColumns(typeLabels, formatDisplayDate)}
          resource="erp.accounts"
        />
      </PageHeader>
      <DeletedItemsCardSection
        data={data}
        filterType={filterType}
        formatDisplayDate={formatDisplayDate}
        handlePermanentDelete={handlePermanentDelete}
        handleRestore={handleRestore}
        itemKey={itemKey}
        items={items}
        permanentDeleteMutation={permanentDeleteMutation}
        restoreMutation={restoreMutation}
        selectedItems={selectedItems}
        setDetailItem={setDetailItem}
        setFilterType={setFilterType}
        setSelectedItems={setSelectedItems}
        setShowBulkDeleteDialog={setShowBulkDeleteDialog}
        toggleAll={toggleAll}
        toggleItem={toggleItem}
      />

      <AlertDialog open={showBulkDeleteDialog} onOpenChange={setShowBulkDeleteDialog}>
        <AlertDialogContent>
          <PermanentlyDeleteItemsAlertDialogHeader selectedItems={selectedItems} />
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-bulk-delete">{t("deleted-items.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const toDelete = items
                  .filter((item) => selectedItems.has(itemKey(item)))
                  .map(({ type, id }) => ({ type, id }));
                bulkDeleteMutation.mutate(toDelete);
              }}
              data-testid="button-confirm-bulk-delete"
            >
              {bulkDeleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin me-2" /> : null}
              {t("deleted-items.deleteForever")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDialog.open} onOpenChange={(open) => setConfirmDialog({ ...confirmDialog, open })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              {confirmDialog.action === "delete" && <AlertTriangle className="h-5 w-5 text-destructive" />}
              {confirmDialog.action === "restore"
                ? t("deleted-items.restoreItem")
                : t("deleted-items.permanentlyDelete")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDialog.action === "restore" ? (
                <>
                  {tNode("deleted-items.restoreMakeActive", {
                    name: (
                      <strong>
                        {confirmDialog.item?.name} ({confirmDialog.item?.code || t("deleted-items.noCode")})
                      </strong>
                    ),
                  })}
                </>
              ) : (
                <>
                  {tNode("deleted-items.permanentlyDeleteAction", {
                    name: (
                      <strong>
                        {confirmDialog.item?.name} ({confirmDialog.item?.code || t("deleted-items.noCode")})
                      </strong>
                    ),
                  })}
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-dialog">{t("deleted-items.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmAction}
              className={
                confirmDialog.action === "delete"
                  ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : ""
              }
              data-testid="button-confirm-dialog"
            >
              {restoreMutation.isPending || permanentDeleteMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin me-2" />
              ) : null}
              {confirmDialog.action === "restore" ? t("deleted-items.restore") : t("deleted-items.deleteForever")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DeletedItemsSheet
        detailItem={detailItem}
        entriesLoading={entriesLoading}
        formatDisplayDate={formatDisplayDate}
        handlePermanentDelete={handlePermanentDelete}
        handleRestore={handleRestore}
        permanentDeleteMutation={permanentDeleteMutation}
        restoreMutation={restoreMutation}
        setDetailItem={setDetailItem}
        voucherEntries={voucherEntries}
      />
    </div>
  );
}

function PermanentlyDeleteItemsAlertDialogHeader({
  selectedItems,
}: {
  selectedItems: ReturnType<typeof useDeletedItemsState>["selectedItems"];
}) {
  const { tNode } = useModuleTranslation(deletedItemsCatalog);
  return (
    <AlertDialogHeader>
      <AlertDialogTitle className="flex items-center gap-2">
        <AlertTriangle className="h-5 w-5 text-destructive" />
        {tNode("deleted-items.permanentlyDeleteItems", { count: selectedItems.size })}
      </AlertDialogTitle>
      <AlertDialogDescription>
        {tNode("deleted-items.permanentlyRemoveAll", { count: selectedItems.size })}
      </AlertDialogDescription>
    </AlertDialogHeader>
  );
}
