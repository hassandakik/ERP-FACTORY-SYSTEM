// Extracted from ./POS.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { InvoiceTemplate, type InvoiceSale } from "./pos-components/InvoiceTemplate";
import { POSHeader } from "./pos-components/POSHeader";
import { PosCheckoutStrip } from "./pos-components/PosCheckoutStrip";
import { PosMobileLayout } from "./pos-components/PosMobileLayout";
import { PosSaleScreen } from "./pos-components/PosSaleLayout";
import { GoldenCoastPosReadinessAlert } from "./pos-components/GoldenCoastPosReadinessAlert";
import type { exportPosTransaction } from "./posTransactionExport";
import { POSDesktopWorkspace } from "./POSDesktopWorkspace";
import { POSSaleDialogs } from "./POSSaleDialogs";
import type { usePOSState } from "./POSUsePOSState";

type POSState = ReturnType<typeof usePOSState>;

interface POSSaleViewProps {
  state: POSState;
  assignedPosLocations: NonNullable<POSState["posAssignedLocations"]>;
  editNotReady: boolean;
  handleExportTransaction(): ReturnType<typeof exportPosTransaction>;
}

export function POSSaleView({ state, assignedPosLocations, editNotReady, handleExportTransaction }: POSSaleViewProps) {
  const {
    activeLocation,
    allLocations,
    authUser,
    bankAccounts,
    cashLedgerAccounts,
    companySettings,
    customerAccounts,
    customerComboOpen,
    drafts,
    editVoucherId,
    ensureItemSellable,
    exchangeRate,
    fmtAmount,
    goldenCoastPosBlocked,
    goldenCoastPosSaveDisabled,
    goldenCoastReadiness,
    handleDetailedExport,
    handleExportInventory,
    handleSaveSale,
    handleSummaryExport,
    hasValidItems,
    inventory,
    isCreditSale,
    isSpCompany,
    lastAutosaved,
    mobileCustomerComboOpen,
    mobileSearchInputRef,
    navigate,
    notes,
    paymentAccountId,
    paymentAccountType,
    posSelectedLocation,
    posUser,
    posWritesDisabled,
    printRef,
    resolveItemRate,
    rows,
    saleDate,
    saveDraftMutation,
    saveMutation,
    savedSale,
    searchTerm,
    selectItem,
    selectedCompany,
    selectedCustomerId,
    setCustomerComboOpen,
    setIsCreditSale,
    setMobileCustomerComboOpen,
    setNotes,
    setPaymentAccountId,
    setPaymentAccountType,
    setPosSelectedLocation,
    setRows,
    setSaleDate,
    setSearchTerm,
    setSelectedCustomerId,
    setSelectedLocation,
    setShowDraftDialog,
    setShowStockPrompt,
    updateRow,
  } = state;

  return (
    <PosSaleScreen variant="erp">
      <POSHeader
        posUser={posUser}
        editVoucherId={editVoucherId}
        activeLocation={activeLocation}
        showPosImport={!posUser || Boolean(companySettings?.posExcelImportEnabled)}
        onExportInventory={handleExportInventory}
        onImportClick={() => navigate("/pos-import")}
        onShowStockReport={() => setShowStockPrompt(true)}
        navigate={navigate}
        saveMutation={saveMutation}
        hasValidItems={hasValidItems}
        disableSave={goldenCoastPosSaveDisabled || posWritesDisabled || editNotReady}
        handleSaveSale={handleSaveSale}
        lastAutosaved={lastAutosaved}
        drafts={drafts}
        onOpenDraftDialog={() => setShowDraftDialog(true)}
        onUpdateDraft={posWritesDisabled ? undefined : () => saveDraftMutation.mutate(undefined)}
        onSummaryExport={handleSummaryExport}
        onDetailedExport={handleDetailedExport}
        onExportTransaction={
          editVoucherId && hasRolePermission(authUser?.role, "system.admin") ? handleExportTransaction : undefined
        }
      />

      <PosCheckoutStrip
        posUser={posUser}
        editVoucherId={editVoucherId}
        activeLocation={activeLocation}
        allLocations={allLocations}
        posAssignedLocations={assignedPosLocations}
        posSelectedLocation={posSelectedLocation}
        setPosSelectedLocation={setPosSelectedLocation}
        setSelectedLocation={setSelectedLocation}
        saleDate={saleDate}
        setSaleDate={setSaleDate}
        paymentAccountType={paymentAccountType}
        setPaymentAccountType={setPaymentAccountType}
        paymentAccountId={paymentAccountId}
        setPaymentAccountId={setPaymentAccountId}
        isCreditSale={isCreditSale}
        setIsCreditSale={setIsCreditSale}
        customerComboOpen={customerComboOpen}
        setCustomerComboOpen={setCustomerComboOpen}
        selectedCustomerId={selectedCustomerId}
        setSelectedCustomerId={setSelectedCustomerId}
        customerAccounts={customerAccounts}
        bankAccounts={bankAccounts}
        cashLedgerAccounts={cashLedgerAccounts}
        isSpCompany={isSpCompany}
      />

      {goldenCoastPosBlocked && <GoldenCoastPosReadinessAlert blockers={goldenCoastReadiness?.blockers} />}

      <POSDesktopWorkspace state={state} />

      {/* ── Mobile layout ── */}
      <PosMobileLayout
        posUser={posUser}
        editVoucherId={editVoucherId}
        activeLocation={activeLocation}
        allLocations={allLocations}
        posAssignedLocations={assignedPosLocations}
        posSelectedLocation={posSelectedLocation}
        setPosSelectedLocation={setPosSelectedLocation}
        setSelectedLocation={setSelectedLocation}
        saleDate={saleDate}
        setSaleDate={setSaleDate}
        paymentAccountType={paymentAccountType}
        setPaymentAccountType={setPaymentAccountType}
        paymentAccountId={paymentAccountId}
        setPaymentAccountId={setPaymentAccountId}
        bankAccounts={bankAccounts}
        cashLedgerAccounts={cashLedgerAccounts}
        isCreditSale={isCreditSale}
        setIsCreditSale={setIsCreditSale}
        mobileCustomerComboOpen={mobileCustomerComboOpen}
        setMobileCustomerComboOpen={setMobileCustomerComboOpen}
        selectedCustomerId={selectedCustomerId}
        setSelectedCustomerId={setSelectedCustomerId}
        customerAccounts={customerAccounts}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        mobileSearchInputRef={mobileSearchInputRef}
        inventory={inventory}
        selectItem={selectItem}
        ensureItemSellable={ensureItemSellable}
        resolveItemRate={resolveItemRate}
        rows={rows}
        setRows={setRows}
        updateRow={updateRow}
        notes={notes}
        setNotes={setNotes}
        saveMutation={saveMutation}
        hasValidItems={hasValidItems}
        disableSave={goldenCoastPosSaveDisabled || posWritesDisabled || editNotReady}
        handleSaveSale={handleSaveSale}
        formatDisplayAmount={fmtAmount}
        isSpCompany={isSpCompany}
      />

      <POSSaleDialogs state={state} />

      <InvoiceTemplate
        printRef={printRef}
        savedSale={savedSale as InvoiceSale}
        printUserName={posUser?.fullName || authUser?.fullName || "User"}
        selectedCompany={selectedCompany}
        exchangeRate={exchangeRate}
        fmtPrint={(v) => String(v)}
        fmtPrintCurrency={(v) => String(v)}
      />
    </PosSaleScreen>
  );
}
