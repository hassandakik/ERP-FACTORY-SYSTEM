import { isAutomaticPrinterMode } from "@/lib/zebraPrint";
import { OfflineReviewDraftControls } from "@/components/OfflineReviewDraftControls";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { ConfirmStockEntryDialog, QuickCreateProductDialog, AdminAuthDialog } from "./StockEntryDialogs";
import { StockEntrySidebar } from "./StockEntrySidebar";
import type { StockEntryTabProps } from "./useStockEntryTabFormState";
import { useStockEntryTabState } from "./useStockEntryTabState";
import { StockEntryTabSection } from "./StockEntryTabSection";
import type { StockEntryPrintWindows } from "./stockEntrySubmissionHelpers";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

export function StockEntryTab(props: StockEntryTabProps) {
  const {
    activeCategories,
    activeLocations,
    adminAuthOpen,
    allCustomers,
    assignProductionPosition,
    assignWorker,
    cart,
    confirmDialogOpen,
    entryDate,
    filteredProducts,
    filteredWorkers,
    handleConfirmClick,
    handleScan,
    handleScanKeyDown,
    logoPickerOpen,
    onOpenHistory,
    pendingCreateName,
    preOpenedWindowsRef,
    productionPositionByProduct,
    productionPositions,
    reviewDraft,
    quickCreateCategoryId,
    quickCreateGrade,
    quickCreateMutation,
    quickCreateName,
    quickCreateOpen,
    quickCreateWeight,
    removeItem,
    scanError,
    scanInput,
    scanRef,
    selectProduct,
    selectedCustomerId,
    selectedLocationId,
    selectedLogoId,
    setAdminAuthOpen,
    setConfirmDialogOpen,
    setEntryDate,
    setLogoOverride,
    setLogoPickerOpen,
    setPendingAdminAuth,
    setPendingCreateName,
    setQty,
    setQuickCreateCategoryId,
    setQuickCreateGrade,
    setQuickCreateName,
    setQuickCreateOpen,
    setQuickCreateWeight,
    setScanInput,
    setSelectedCustomerId,
    setSelectedLocationId,
    setShowDropdown,
    setWorkerCategoryFilter,
    setWorkerCategoryFilterManual,
    showDropdown,
    showHistory,
    stockEntryMutation,
    totalKg,
    totalQty,
    updateQty,
    updateWeight,
    workerCategoryFilter,
    workerCategoryGroups,
    workers,
  } = useStockEntryTabState(props);

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12 xl:gap-6">
      <StockEntryTabSection
        allCustomers={allCustomers}
        assignProductionPosition={assignProductionPosition}
        assignWorker={assignWorker}
        cart={cart}
        filteredProducts={filteredProducts}
        filteredWorkers={filteredWorkers}
        handleScan={handleScan}
        handleScanKeyDown={handleScanKeyDown}
        logoPickerOpen={logoPickerOpen}
        onOpenHistory={onOpenHistory}
        productionPositionByProduct={productionPositionByProduct}
        productionPositions={productionPositions}
        removeItem={removeItem}
        scanError={scanError}
        scanInput={scanInput}
        scanRef={scanRef}
        selectProduct={selectProduct}
        setAdminAuthOpen={setAdminAuthOpen}
        setLogoOverride={setLogoOverride}
        setLogoPickerOpen={setLogoPickerOpen}
        setPendingCreateName={setPendingCreateName}
        setQty={setQty}
        setScanInput={setScanInput}
        setShowDropdown={setShowDropdown}
        showDropdown={showDropdown}
        showHistory={showHistory}
        updateQty={updateQty}
        updateWeight={updateWeight}
        workerCategoryFilter={workerCategoryFilter}
        workers={workers}
      />

      <div className="stock-entry-options min-w-0 space-y-6 xl:col-span-4">
        <StockEntrySidebar
          selectedLocationId={selectedLocationId}
          onLocationChange={setSelectedLocationId}
          activeLocations={activeLocations || []}
          entryDate={entryDate}
          onEntryDateChange={setEntryDate}
          workerCategoryFilter={workerCategoryFilter}
          onWorkerCategoryFilterChange={(val) => {
            setWorkerCategoryFilter(val);
            setWorkerCategoryFilterManual(true);
          }}
          workerCategoryGroups={workerCategoryGroups}
          selectedCustomerId={selectedCustomerId}
          onCustomerIdChange={setSelectedCustomerId}
          allCustomers={allCustomers}
          totalQty={totalQty}
          totalKg={totalKg}
          isPending={stockEntryMutation.isPending || reviewDraft.busy}
          onConfirm={handleConfirmClick}
        />
        <OfflineReviewDraftControls {...reviewDraft} disabled={stockEntryMutation.isPending || confirmDialogOpen} />
      </div>

      <ConfirmStockEntryDialog
        open={confirmDialogOpen}
        onOpenChange={setConfirmDialogOpen}
        cart={cart}
        entryDate={entryDate}
        totalQty={totalQty}
        totalKg={totalKg}
        selectedLogoId={selectedLogoId}
        isPending={stockEntryMutation.isPending}
        onConfirm={() => submitEntryPrint(cart, preOpenedWindowsRef, stockEntryMutation.mutate)}
      />

      <QuickCreateProductDialog
        open={quickCreateOpen}
        onOpenChange={setQuickCreateOpen}
        grade={quickCreateGrade}
        onGradeChange={setQuickCreateGrade}
        name={quickCreateName}
        onNameChange={setQuickCreateName}
        categoryId={quickCreateCategoryId}
        onCategoryChange={setQuickCreateCategoryId}
        weight={quickCreateWeight}
        onWeightChange={setQuickCreateWeight}
        activeCategories={activeCategories}
        isPending={quickCreateMutation.isPending}
        onSubmit={() => quickCreateMutation.mutate()}
      />

      <AdminAuthDialog
        open={adminAuthOpen}
        onOpenChange={(open) => {
          setAdminAuthOpen(open);
          if (!open) setPendingCreateName("");
        }}
        action={factoryProductionText("factory-production.createANewBaleProduct")}
        onAuthorized={(credentials) => {
          setPendingAdminAuth(credentials);
          setAdminAuthOpen(false);
          setQuickCreateName(pendingCreateName);
          setQuickCreateOpen(true);
        }}
      />
    </div>
  );
}

function submitEntryPrint(
  cart: readonly { pending?: boolean }[],
  windows: React.MutableRefObject<StockEntryPrintWindows | null>,
  submit: (pending: boolean) => void
) {
  const pending = cart.some((item) => item.pending);
  const ready = cart.some((item) => !item.pending);
  if (OFFLINE_MODE_ENABLED && isKnownOffline()) return submit(pending);
  windows.current = isAutomaticPrinterMode()
    ? null
    : {
        a4: ready ? window.open("", "_blank") : null,
        sticker: window.open("", "_blank"),
        pendingSticker: pending && ready ? window.open("", "_blank") : null,
      };
  submit(pending);
}
