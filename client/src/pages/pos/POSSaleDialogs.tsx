// Extracted from ./POS.tsx
import { POSDialogs } from "./pos-components/POSDialogs";
import type { usePOSState } from "./POSUsePOSState";

type POSState = ReturnType<typeof usePOSState>;

export function POSSaleDialogs({ state }: { state: POSState }) {
  const {
    activeLocation,
    canSendWhatsApp,
    deleteDraftMutation,
    drafts,
    editVoucherId,
    handleLoadDraft,
    handleNewSale,
    handlePrint,
    handleSendInvoiceWhatsApp,
    handleSendWhatsAppReport,
    handleStockPrint,
    invoiceWaStatus,
    isCreditSale,
    navigate,
    posWritesDisabled,
    sendingInvoiceWhatsApp,
    sendingWhatsApp,
    setShowDraftDialog,
    setShowPrintDialog,
    setShowStockPrompt,
    setZeroStockAlert,
    showDraftDialog,
    showPrintDialog,
    showStockPrompt,
    stockInventory,
    stockInventoryLoading,
    stockPrintRef,
    stockWaStatus,
    zeroStockAlert,
    zeroStockItem,
  } = state;

  return (
    <POSDialogs
      zeroStockAlert={zeroStockAlert}
      setZeroStockAlert={setZeroStockAlert}
      zeroStockItem={zeroStockItem}
      showDraftDialog={showDraftDialog}
      setShowDraftDialog={setShowDraftDialog}
      drafts={drafts}
      handleLoadDraft={handleLoadDraft}
      deleteDraftMutation={deleteDraftMutation}
      allowDraftMutations={!posWritesDisabled}
      showPrintDialog={showPrintDialog}
      setShowPrintDialog={setShowPrintDialog}
      editVoucherId={editVoucherId}
      handleNewSale={handleNewSale}
      navigate={navigate}
      activeLocation={activeLocation}
      invoiceWaStatus={invoiceWaStatus}
      handleSendInvoiceWhatsApp={handleSendInvoiceWhatsApp}
      sendingInvoiceWhatsApp={sendingInvoiceWhatsApp}
      stockWaStatus={stockWaStatus}
      handleSendStockWhatsApp={handleSendWhatsAppReport}
      sendingWhatsApp={sendingWhatsApp}
      canSendWhatsApp={canSendWhatsApp}
      handlePrint={handlePrint}
      isCreditSale={isCreditSale}
      showStockPrompt={showStockPrompt}
      setShowStockPrompt={setShowStockPrompt}
      stockInventoryLoading={stockInventoryLoading}
      handleStockPrint={handleStockPrint}
      handleSendWhatsAppReport={handleSendWhatsAppReport}
      stockInventory={stockInventory.map((item) => ({
        stockItemName: item.stockItemName,
        stockItemCode: item.stockItemCode,
        stock: parseFloat(item.quantity),
      }))}
      stockPrintRef={stockPrintRef}
    />
  );
}
