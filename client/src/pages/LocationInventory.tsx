import { LocationInventoryMovementFilter } from "./location-inventory/LocationInventoryMovementFilter";
import type { AuthMe } from "@shared/apiTypes";
import { LocationInventoryPageHeader } from "./LocationInventoryPageHeader";
import { LocationInventoryContent } from "./LocationInventoryContent";
import { LocationInventoryPageDialogs } from "./LocationInventoryPageDialogs";
import { LocationInventoryLocationDialogsHost } from "./LocationInventoryLocationDialogsHost";
import { useLocationInventoryModel } from "./useLocationInventoryModel";

export default function LocationInventory({
  posUser,
  stockQueryEnabled = false,
}: { posUser?: AuthMe; stockQueryEnabled?: boolean } = {}) {
  const locationInventoryModel = useLocationInventoryModel(posUser);
  const {
    navigate,
    formatAmount,
    selectedLocationLocal,
    setSelectedLocationLocal,
    selectedGroup,
    setSelectedGroup,
    selectedRowIndex,
    setSelectedRowIndex,
    viewAllItems,
    setViewAllItems,
    locationSearchTerm,
    setLocationSearchTerm,
    groupSearchTerm,
    setGroupSearchTerm,
    itemSearchTerm,
    setItemSearchTerm,
    asOfDate,
    setAsOfDate,
    fromDate,
    setFromDate,
    showNegativeStock,
    setShowNegativeStock,
    showZeroStock,
    setShowZeroStock,
    negativeSearchTerm,
    setNegativeSearchTerm,
    showAllStock,
    setShowAllStock,
    allStockGroupFilter,
    setAllStockGroupFilter,
    allStockSearchTerm,
    setAllStockSearchTerm,
    allStockLocationFilter,
    setAllStockLocationFilter,
    allStockCategoryFilter,
    setAllStockCategoryFilter,
    itemCategoryFilter,
    setItemCategoryFilter,
    groupCategoryFilter,
    setGroupCategoryFilter,
    allStockSelectedRowIndex,
    stockMovementOpen,
    setStockMovementOpen,
    stockMovementItem,
    setStockMovementItem,
    stockMovementPeriod,
    setStockMovementPeriod,
    drillMonth,
    setDrillMonth,
    allStockTableRef,
    deleteDialogOpen,
    setDeleteDialogOpen,
    isDeleting,
    archiveDialogOpen,
    setArchiveDialogOpen,
    isArchiving,
    renameDialogOpen,
    setRenameDialogOpen,
    renamingLocation,
    renameInput,
    setRenameInput,
    renameDeductionInput,
    setRenameDeductionInput,
    waGroupDialogOpen,
    setWaGroupDialogOpen,
    waGroupLocation,
    waGroupSearch,
    setWaGroupSearch,
    waGroupSelectedId,
    setWaGroupSelectedId,
    createLocationOpen,
    setCreateLocationOpen,
    createLocationName,
    setCreateLocationName,
    openRenameDialog,
    openWaGroupDialog,
    handleDeleteLocation,
    handleArchiveStockGroup,
    goBackToLocations,
    renameLocationMutation,
    createLocationMutation,
    waGroupMutation,
    waTestMutation,
    canChangeExistingRecords,
    canCreate,
    canManageWhatsapp,
    waChats,
    waChatsLoading,
    locations,
    locationsLoading,
    allInventoryData,
    allInventoryLoading,
    allNegativeStock,
    negativeStockLoading,
    negativeStockError,
    categoriesList,
    handlePrintWithOption,
    handleExportInventory,
    handlePrintGroup,
    allInventoryLocations,
    allInventoryGroups,
    filteredCombinedRows,
    openingInventoryMap,
    showMovement,
    activeInventoryData,
    activeInventoryLoading,
    inventory,
    stockGroups,
    filteredStockGroups,
    filteredStockItems,
    allItemsFiltered,
    totalQty,
    totalValue,
    totalItems,
  } = locationInventoryModel;

  // The server is authoritative: unauthorized POS inventory responses null both
  // cost fields. One capability value is then shared by every inventory view so
  // group summaries, item rows, totals and cost exports cannot disagree.
  const canViewInventoryCost =
    !posUser || activeInventoryData.some((item) => item.averageRate !== null && item.averageRate !== undefined);

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col min-h-0 h-full">
      <LocationInventoryPageHeader
        posUser={posUser}
        showNegativeStock={showNegativeStock}
        setShowNegativeStock={setShowNegativeStock}
        selectedLocationLocal={selectedLocationLocal}
        showAllStock={showAllStock}
        locationsLoading={locationsLoading}
        locations={locations}
        negativeStockLoading={negativeStockLoading}
        negativeStockError={negativeStockError}
        allNegativeStock={allNegativeStock}
      />

      <LocationInventoryMovementFilter
        selectedLocationLocal={selectedLocationLocal}
        viewAllItems={viewAllItems}
        fromDate={fromDate}
        setFromDate={setFromDate}
        asOfDate={asOfDate}
        setAsOfDate={setAsOfDate}
      />

      <LocationInventoryContent
        stockQueryEnabled={!posUser && stockQueryEnabled}
        showAllStock={showAllStock}
        setShowAllStock={setShowAllStock}
        allInventoryLoading={allInventoryLoading}
        filteredCombinedRows={filteredCombinedRows}
        allInventoryData={allInventoryData}
        allInventoryLocations={allInventoryLocations}
        locations={locations}
        allInventoryGroups={allInventoryGroups}
        categoriesList={categoriesList}
        allStockSearchTerm={allStockSearchTerm}
        setAllStockSearchTerm={setAllStockSearchTerm}
        allStockGroupFilter={allStockGroupFilter}
        setAllStockGroupFilter={setAllStockGroupFilter}
        allStockLocationFilter={allStockLocationFilter}
        setAllStockLocationFilter={setAllStockLocationFilter}
        allStockCategoryFilter={allStockCategoryFilter}
        setAllStockCategoryFilter={setAllStockCategoryFilter}
        allStockSelectedRowIndex={allStockSelectedRowIndex}
        setStockMovementItem={setStockMovementItem}
        setStockMovementOpen={setStockMovementOpen}
        formatAmount={formatAmount}
        posUser={posUser}
        allStockTableRef={allStockTableRef}
        selectedLocationLocal={selectedLocationLocal}
        selectedGroup={selectedGroup}
        viewAllItems={viewAllItems}
        goBackToLocations={goBackToLocations}
        setSelectedGroup={setSelectedGroup}
        setViewAllItems={setViewAllItems}
        setItemSearchTerm={setItemSearchTerm}
        showNegativeStock={showNegativeStock}
        setShowNegativeStock={setShowNegativeStock}
        canCreate={canCreate}
        setCreateLocationOpen={setCreateLocationOpen}
        locationsLoading={locationsLoading}
        setSelectedLocationLocal={setSelectedLocationLocal}
        setGroupSearchTerm={setGroupSearchTerm}
        setGroupCategoryFilter={setGroupCategoryFilter}
        locationSearchTerm={locationSearchTerm}
        setLocationSearchTerm={setLocationSearchTerm}
        canManageWhatsapp={canManageWhatsapp}
        canChangeExistingRecords={canChangeExistingRecords}
        openRenameDialog={openRenameDialog}
        openWaGroupDialog={openWaGroupDialog}
        canViewInventoryCost={canViewInventoryCost}
        activeInventoryLoading={activeInventoryLoading}
        stockGroups={stockGroups}
        totalItems={totalItems}
        totalQty={totalQty}
        totalValue={totalValue}
        handleExportInventory={handleExportInventory}
        handlePrintWithOption={handlePrintWithOption}
        handlePrintGroup={handlePrintGroup}
        showZeroStock={showZeroStock}
        setShowZeroStock={setShowZeroStock}
        setDeleteDialogOpen={setDeleteDialogOpen}
        groupSearchTerm={groupSearchTerm}
        groupCategoryFilter={groupCategoryFilter}
        filteredStockGroups={filteredStockGroups}
        setItemCategoryFilter={setItemCategoryFilter}
        setArchiveDialogOpen={setArchiveDialogOpen}
        itemSearchTerm={itemSearchTerm}
        itemCategoryFilter={itemCategoryFilter}
        filteredStockItems={filteredStockItems}
        showMovement={showMovement}
        openingInventoryMap={openingInventoryMap}
        selectedRowIndex={selectedRowIndex}
        setSelectedRowIndex={setSelectedRowIndex}
        navigate={navigate}
        inventory={inventory}
        allItemsFiltered={allItemsFiltered}
      />

      {/* ── Dialogs ────────────────────────────────────────────────────────── */}
      <LocationInventoryPageDialogs
        createLocationOpen={createLocationOpen}
        setCreateLocationOpen={setCreateLocationOpen}
        createLocationName={createLocationName}
        setCreateLocationName={setCreateLocationName}
        createLocationMutation={createLocationMutation}
        showNegativeStock={showNegativeStock}
        setShowNegativeStock={setShowNegativeStock}
        selectedLocationLocal={selectedLocationLocal}
        negativeStockLoading={negativeStockLoading}
        allNegativeStock={allNegativeStock}
        negativeSearchTerm={negativeSearchTerm}
        setNegativeSearchTerm={setNegativeSearchTerm}
      />

      <LocationInventoryLocationDialogsHost
        renameDialogOpen={renameDialogOpen}
        setRenameDialogOpen={setRenameDialogOpen}
        renamingLocation={renamingLocation}
        renameInput={renameInput}
        setRenameInput={setRenameInput}
        renameDeductionInput={renameDeductionInput}
        setRenameDeductionInput={setRenameDeductionInput}
        renameLocationMutation={renameLocationMutation}
        deleteDialogOpen={deleteDialogOpen}
        setDeleteDialogOpen={setDeleteDialogOpen}
        isDeleting={isDeleting}
        handleDeleteLocation={handleDeleteLocation}
        selectedLocationLocal={selectedLocationLocal}
        archiveDialogOpen={archiveDialogOpen}
        setArchiveDialogOpen={setArchiveDialogOpen}
        isArchiving={isArchiving}
        handleArchiveStockGroup={handleArchiveStockGroup}
        selectedGroup={selectedGroup}
        waGroupDialogOpen={waGroupDialogOpen}
        setWaGroupDialogOpen={setWaGroupDialogOpen}
        waChats={waChats}
        waChatsLoading={waChatsLoading}
        waGroupSearch={waGroupSearch}
        setWaGroupSearch={setWaGroupSearch}
        waGroupSelectedId={waGroupSelectedId}
        setWaGroupSelectedId={setWaGroupSelectedId}
        waGroupMutation={waGroupMutation}
        waTestMutation={waTestMutation}
        waGroupLocation={waGroupLocation}
        stockMovementOpen={stockMovementOpen}
        setStockMovementOpen={setStockMovementOpen}
        stockMovementItem={stockMovementItem}
        setStockMovementItem={setStockMovementItem}
        stockMovementPeriod={stockMovementPeriod}
        setStockMovementPeriod={setStockMovementPeriod}
        drillMonth={drillMonth}
        setDrillMonth={setDrillMonth}
        formatAmount={formatAmount}
        navigate={navigate}
      />
    </div>
  );
}
