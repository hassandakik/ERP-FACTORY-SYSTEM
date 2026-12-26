// Extracted from ./DeletedItems.tsx to keep that module under the source-size cap.
import type { DeletedItemsResponse } from "./useDeletedItemsStateModel";
import type { JSX } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page-state";
import { Trash2, X } from "lucide-react";
import { typeLabels, useDeletedItemsState } from "./useDeletedItemsState";
import { DeletedItemsCardSectionContent } from "./DeletedItemsCardSectionContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { deletedItemsCatalog, DeletedItemsMessage, deletedItemsText } from "@/i18n/catalog/deleted-items";
/** Button that opens the record-type filter. */
function DeletedTypeFilterTrigger() {
  const { t } = useModuleTranslation(deletedItemsCatalog);
  return (
    <SelectTrigger
      className="w-full sm:w-[180px]"
      aria-label={t("deleted-items.filter2")}
      data-testid="select-filter-type"
    >
      <SelectValue placeholder={t("deleted-items.allTypes2")} />
    </SelectTrigger>
  );
}

/** Record types that can be listed, by area. */
/** Stock groups, accounts, people, vouchers and sales without an owner. */
function AccountTypeOptions({ data }: { data: DeletedItemsResponse | undefined }) {
  const { tNode } = useModuleTranslation(deletedItemsCatalog);
  return (
    <>
      <SelectItem value="stockGroup">
        {tNode("deleted-items.stockGroups", { count: data?.stockGroups.length || 0 })}
      </SelectItem>
      <SelectItem value="ledgerAccount">
        {tNode("deleted-items.ledgerAccounts", { count: data?.ledgerAccounts.length || 0 })}
      </SelectItem>
      <SelectItem value="employee">
        {tNode("deleted-items.employees", { count: data?.employees.length || 0 })}
      </SelectItem>
      <SelectItem value="customer">
        {tNode("deleted-items.customers", { count: data?.customers.length || 0 })}
      </SelectItem>
      <SelectItem value="supplier">
        {tNode("deleted-items.suppliers", { count: data?.suppliers.length || 0 })}
      </SelectItem>
      <SelectItem value="bankAccount">
        {tNode("deleted-items.bankAccounts", { count: data?.bankAccounts.length || 0 })}
      </SelectItem>
      <SelectItem value="voucher">{tNode("deleted-items.vouchers", { count: data?.vouchers?.length || 0 })}</SelectItem>
      <SelectItem value="orphanedPosSale">
        {tNode("deleted-items.orphanedPosSales", { count: data?.orphanedPosSales?.length || 0 })}
      </SelectItem>
    </>
  );
}

function DeletedTypeOptions({
  renderSelectItem,
  resolveLocations,
  resolveStockItems,
  data,
  renderBaleProducts,
  renderRawAdjustments,
}: {
  renderSelectItem: () => JSX.Element;
  resolveLocations: () => number;
  resolveStockItems: () => number;
  data: DeletedItemsResponse | undefined;
  renderBaleProducts: () => number;
  renderRawAdjustments: () => number;
}) {
  const { tNode } = useModuleTranslation(deletedItemsCatalog);
  return (
    <SelectContent>
      {renderSelectItem()}
      <SelectItem value="location">
        {tNode("deleted-items.locations", { resolveLocations: resolveLocations() })}
      </SelectItem>
      <SelectItem value="stockItem">
        {tNode("deleted-items.stockItems", { resolveStockItems: resolveStockItems() })}
      </SelectItem>
      <AccountTypeOptions data={data} />
      <SelectItem value="factoryCategory">
        {tNode("deleted-items.factoryCategories", { count: data?.factoryCategories?.length || 0 })}
      </SelectItem>
      <SelectItem value="factoryBaleProduct">
        {tNode("deleted-items.baleProducts", { renderBaleProducts: renderBaleProducts() })}
      </SelectItem>
      <SelectItem value="factoryContainer">
        {tNode("deleted-items.containers", { count: data?.factoryContainers?.length || 0 })}
      </SelectItem>
      <SelectItem value="factoryRawStock">
        {tNode("deleted-items.rawStockReceipts", { count: data?.factoryRawStock?.length || 0 })}
      </SelectItem>
      <SelectItem value="factoryRawMaterialAdjustment">
        {tNode("deleted-items.rawMaterialAdjustments", { renderRawAdjustments: renderRawAdjustments() })}
      </SelectItem>
      <SelectItem value="factoryMixBatch">
        {tNode("deleted-items.mixBatches", { count: data?.factoryMixBatches?.length || 0 })}
      </SelectItem>
      <SelectItem value="factoryBale">
        {tNode("deleted-items.bales", { count: data?.factoryBales?.length || 0 })}
      </SelectItem>
      <SelectItem value="customerProforma">
        {tNode("deleted-items.proformaInvoices", { count: data?.customerProformas?.length || 0 })}
      </SelectItem>
      <SelectItem value="customerOrder">
        {tNode("deleted-items.customerInvoicesOrders", { count: data?.customerOrders?.length || 0 })}
      </SelectItem>
    </SelectContent>
  );
}

export function DeletedItemsCardSection({
  data,
  filterType,
  formatDisplayDate,
  handlePermanentDelete,
  handleRestore,
  itemKey,
  items,
  permanentDeleteMutation,
  restoreMutation,
  selectedItems,
  setDetailItem,
  setFilterType,
  setSelectedItems,
  setShowBulkDeleteDialog,
  toggleAll,
  toggleItem,
}: Pick<
  ReturnType<typeof useDeletedItemsState>,
  | "data"
  | "filterType"
  | "formatDisplayDate"
  | "handlePermanentDelete"
  | "handleRestore"
  | "itemKey"
  | "items"
  | "permanentDeleteMutation"
  | "restoreMutation"
  | "selectedItems"
  | "setDetailItem"
  | "setFilterType"
  | "setSelectedItems"
  | "setShowBulkDeleteDialog"
  | "toggleAll"
  | "toggleItem"
>) {
  const { t, tNode } = useModuleTranslation(deletedItemsCatalog);
  const renderBaleProducts = () => data?.factoryBaleProducts?.length || 0;
  const renderRawAdjustments = () => data?.factoryRawMaterialAdjustments?.length || 0;
  const renderSelectItem = () => (
    <SelectItem value="all">{tNode("deleted-items.allTypes", { totalCount: data?.totalCount || 0 })}</SelectItem>
  );
  const renderDeletedItemsCardSectionContent = () =>
    items.length === 0 ? (
      <EmptyState
        icon={Trash2}
        title={t("deleted-items.noDeletedItems")}
        description={matchesFilter(filterType)}
        className="py-12"
      />
    ) : (
      <DeletedItemsCardSectionContent
        formatDisplayDate={formatDisplayDate}
        handlePermanentDelete={handlePermanentDelete}
        handleRestore={handleRestore}
        itemKey={itemKey}
        items={items}
        permanentDeleteMutation={permanentDeleteMutation}
        restoreMutation={restoreMutation}
        selectedItems={selectedItems}
        setDetailItem={setDetailItem}
        toggleAll={toggleAll}
        toggleItem={toggleItem}
      />
    );
  const resolveLocations = () => data?.locations.length || 0;
  const resolveStockItems = () => data?.stockItems.length || 0;
  return (
    <Card>
      <CardHeader className="p-3 sm:p-6">
        <div className="flex flex-wrap items-center justify-end gap-4">
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <span className="text-sm text-muted-foreground">{t("deleted-items.filter")}</span>
            <Select value={filterType} onValueChange={setFilterType}>
              <DeletedTypeFilterTrigger />
              <DeletedTypeOptions
                renderSelectItem={renderSelectItem}
                resolveLocations={resolveLocations}
                resolveStockItems={resolveStockItems}
                data={data}
                renderBaleProducts={renderBaleProducts}
                renderRawAdjustments={renderRawAdjustments}
              />
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {selectedCount(selectedItems, setSelectedItems, setShowBulkDeleteDialog)}
        {renderDeletedItemsCardSectionContent()}
      </CardContent>
    </Card>
  );
}
function matchesFilter(filterType: string) {
  return filterType === "all"
    ? deletedItemsText("deleted-items.nothingDeleted")
    : filterType === "orphanedPosSale"
      ? deletedItemsText("deleted-items.noOrphanedPosSales")
      : deletedItemsText("deleted-items.noneOfType", {
          type: typeLabels[filterType]?.toLowerCase() || filterType,
        });
}
function selectedCount(
  selectedItems: Set<string>,
  setSelectedItems: React.Dispatch<React.SetStateAction<Set<string>>>,
  setShowBulkDeleteDialog: React.Dispatch<React.SetStateAction<boolean>>
) {
  return (
    selectedItems.size > 0 && (
      <div className="flex items-center justify-between gap-3 mb-4 px-3 py-2 rounded-md bg-destructive/10 border border-destructive/20">
        <span className="text-sm font-medium text-destructive">
          <DeletedItemsMessage k="deleted-items.itemsSelected" params={{ count: selectedItems.size }} />
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSelectedItems(new Set())}
            data-testid="button-clear-selection"
          >
            <X className="h-4 w-4 me-1" />
            <DeletedItemsMessage k="deleted-items.clear" />
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => setShowBulkDeleteDialog(true)}
            data-testid="button-bulk-delete"
          >
            <Trash2 className="h-4 w-4 me-1" />
            <DeletedItemsMessage k="deleted-items.deleteAllSelected" />
          </Button>
        </div>
      </div>
    )
  );
}
