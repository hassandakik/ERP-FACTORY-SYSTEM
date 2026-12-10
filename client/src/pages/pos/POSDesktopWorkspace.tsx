// Extracted from ./POS.tsx
import { ShoppingCart } from "lucide-react";
import { SaleGrid } from "./pos-components/SaleGrid";
import { InventoryPicker } from "./pos-components/InventoryPicker";
import { PosWorkspaceColumns } from "./pos-components/PosWorkspaceColumns";
import { PosSaleGridWrap, PosSaleNotes, PosSalePanel } from "./pos-components/PosSaleLayout";
import { POS_COLUMNS } from "./utils/posCalculations";
import { POS_PICKER_LIST_ID } from "./usePOSSaleState";
import type { usePOSState } from "./POSUsePOSState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

type POSState = ReturnType<typeof usePOSState>;

export function POSDesktopWorkspace({ state }: { state: POSState }) {
  const { t: mt } = useModuleTranslation(posCatalog);

  const {
    activeCurrency,
    activeRow,
    canSellNegativeStock,
    clearActiveRowTimerRef,
    editVoucherId,
    exchangeRate,
    fmtAmount,
    focusCell,
    handleKeyDown,
    highlightedIndex,
    inputRefs,
    inventory,
    inventoryLoading,
    inventoryPickerSearchRef,
    itemListRef,
    matchingItemCount,
    notes,
    rows,
    searchTerm,
    selectItem,
    selectedCell,
    selectedItemIndex,
    setActiveRow,
    setHighlightedIndex,
    setNotes,
    setRows,
    setSearchTerm,
    setSelectedCell,
    t,
    toast,
    updateRow,
  } = state;

  return (
    <PosWorkspaceColumns layout="erp">
      <PosSalePanel className="flex-1 overflow-y-auto">
        <PosSaleGridWrap>
          {inventoryLoading ? (
            <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground" aria-busy="true">
              {mt("pos.pOSDesktopWorkspace.loadingInventory")}
            </div>
          ) : (
            <SaleGrid
              rows={rows}
              columns={POS_COLUMNS}
              selectedCell={selectedCell}
              highlightedIndex={selectedItemIndex}
              matchingItemCount={matchingItemCount}
              pickerListId={POS_PICKER_LIST_ID}
              setSelectedCell={setSelectedCell}
              updateRow={updateRow}
              handleDeleteRow={(i) => setRows(rows.filter((_, idx) => idx !== i))}
              handleKeyDown={handleKeyDown}
              setActiveRow={setActiveRow}
              setSearchTerm={setSearchTerm}
              setHighlightedIndex={setHighlightedIndex}
              getStockWarning={() => null}
              formatDisplayAmount={fmtAmount}
              activeCurrency={activeCurrency}
              exchangeRate={exchangeRate}
              inputRefs={inputRefs}
              clearActiveRowTimerRef={clearActiveRowTimerRef}
              focusCell={focusCell}
              toast={toast}
              isEditMode={!!editVoucherId}
            />
          )}
        </PosSaleGridWrap>
        <PosSaleNotes
          id="pos-desktop-notes"
          label={t("pos.modern.notes")}
          optionalLabel={t("pos.modern.optional")}
          placeholder={t("pos.modern.notesPlaceholder")}
          value={notes}
          onChange={setNotes}
          testId="input-notes"
        />
        {!rows.some((row) => row.stockItemId || row.itemName?.trim()) && (
          <div
            data-pos-empty-state="true"
            className="hidden lg:flex flex-1 flex-col items-center justify-center px-6 py-10 text-center"
          >
            <span data-pos-empty-icon="true">
              <ShoppingCart className="h-8 w-8" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-base font-semibold">{t("pos.modern.addItems")}</h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">{t("pos.modern.addItemsHint")}</p>
          </div>
        )}
      </PosSalePanel>
      <InventoryPicker
        inventory={inventory}
        // Preserve the row the cashier was typing into. The item-name input
        // blurs when the sidebar is clicked, so activeRow can clear before
        // the click completes; selectedCell is the stable row fallback.
        selectItem={(item) => selectItem(item, activeRow ?? selectedCell.row)}
        onSearchTermChange={setSearchTerm}
        searchInputRef={inventoryPickerSearchRef}
        listId={POS_PICKER_LIST_ID}
        itemListRef={itemListRef}
        highlightedIndex={highlightedIndex}
        setHighlightedIndex={setHighlightedIndex}
        canSellNegativeStock={canSellNegativeStock}
        syncTerm={searchTerm}
      />
    </PosWorkspaceColumns>
  );
}
