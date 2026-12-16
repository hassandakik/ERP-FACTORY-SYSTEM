import { useDraftChanges } from "@/hooks/use-draft-changes";
import { useUnsavedEdits } from "@/hooks/use-unsaved-edits";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { AuthMe } from "@shared/apiTypes";
import { InvoiceTemplate } from "./pos-components/InvoiceTemplate";
import { PrintInvoiceDialog } from "./pos-components/PrintInvoiceDialog";
import { LocationStockReportDialog } from "./pos-components/LocationStockReportDialog";
import { canSeePosExcelFinancials } from "./hooks/posExcelPermissions";
import { usePosSaleExports } from "./hooks/usePosSaleExports";
import { exportPosTransaction } from "./posTransactionExport";
import { usePosEditVoucherHydration } from "./usePosEditVoucherHydration";
import { POSSaleGate } from "./POSSaleGate";
import { POSSaleView } from "./POSSaleView";
import type { PosCart, PosSaleCurrency } from "./sale/posSaleContracts";
import { usePosSaleSession, type PosSaleSession } from "./sale/usePosSaleSession";
import { usePosSettlement, type PosSettlement } from "./sale/usePosSettlement";
import { usePosSaleCurrency } from "./sale/usePosSaleCurrency";
import { usePosCart } from "./sale/usePosCart";
import { usePosInventory } from "./sale/usePosInventory";
import { usePosSaleGrid } from "./sale/usePosSaleGrid";
import { usePosDrafts } from "./sale/usePosDrafts";
import { usePosReceipt } from "./sale/usePosReceipt";
import { usePosStockReport } from "./sale/usePosStockReport";
import { usePosSaleCheckout } from "./sale/usePosSaleCheckout";
import { useZeroStockAlert, ZeroStockAlertDialog } from "./sale/ZeroStockAlert";
import { PosDraftsDialog, PosStockPrintTemplate } from "./pos-components/POSDialogs";

function useSaleGuard(
  session: PosSaleSession,
  cart: PosCart,
  settlement: PosSettlement,
  drafts: ReturnType<typeof usePosDrafts>,
  status: { posted: boolean; pending: boolean }
) {
  const { editVoucherId, editVoucher } = session;
  const { posted, pending } = status;
  useUnsavedEdits(() => pending || (!posted && !editVoucherId && drafts.hasUnsavedDraft()));
  useDraftChanges(
    () => ({
      rows: cart.rows,
      notes: cart.notes,
      date: settlement.saleDate,
      credit: settlement.isCreditSale,
      customer: settlement.selectedCustomerId,
      payment: settlement.paymentAccountId,
      type: settlement.paymentAccountType,
    }),
    Boolean(editVoucherId && editVoucher && !posted)
  );
}

function useSaleStockReport(session: PosSaleSession, receipt: ReturnType<typeof usePosReceipt>) {
  return usePosStockReport({
    activeLocation: session.locations.active,
    editLocationId: session.editVoucher?.locationId,
    receiptOpen: receipt.printDialogOpen,
    canSendWhatsApp: receipt.canSendWhatsApp,
    stockWhatsApp: receipt.stockWhatsApp,
  });
}

/**
 * ERP Point of Sale composition root. One read-only session (who sells, where,
 * under which company rules) feeds independent features that each own their
 * state: settlement, the cart and its currency, the line grid, drafts,
 * checkout, the receipt (print + WhatsApp) and the stock report.
 */
export default function POS(props: { posUser?: AuthMe; editVoucherId?: string }) {
  const session = usePosSaleSession(props);
  const { posUser, editVoucherId, editVoucher, isSpCompany, toast, companyId } = session;
  const location = session.locations;
  const settlement = usePosSettlement(session);
  const currency = usePosSaleCurrency({ companyId, editVoucherId, editVoucher, saleDate: settlement.saleDate });
  const cart = usePosCart({ currency, editVoucherId, companyId });
  const inventory = usePosInventory(location.active, isSpCompany);
  const zeroStock = useZeroStockAlert();
  const grid = usePosSaleGrid({
    cart,
    inventory,
    currency,
    user: session,
    editing: !!editVoucherId,
    toast,
    outOfStock: zeroStock,
  });
  const drafts = usePosDrafts({ session, cart, settlement, inventory: inventory.inventory, currency });
  usePosEditHydration(session, settlement, cart, currency);
  const receipt = usePosReceipt(session, () => startNewSale());
  const stockReport = useSaleStockReport(session, receipt);
  const checkout = usePosSaleCheckout({
    session,
    cart,
    settlement,
    currency,
    focusLine: grid.focusLine,
    onSaved: receipt.onSaved,
    onQueued: () => startNewSale(),
  });
  const exports = usePosSaleExports({
    currencyCode: currency.activeCurrency,
    exchangeRate: currency.exchangeRate,
    rows: cart.rows,
    activeLocation: location.active,
    apiInventory: inventory.apiInventory,
    toast,
    canSeeFinancials: canSeePosExcelFinancials(session.authUser ?? posUser),
  });

  function startNewSale() {
    // A retry of the current sale must keep its request identity, but a new
    // transaction must never reuse an identity from a failed attempt.
    checkout.renewRequestId();
    cart.reset();
    receipt.reset();
    drafts.resetForNewSale();
  }

  const save = checkout.action;
  const sale = { posUser, editVoucherId, isSpCompany };
  useSaleGuard(session, cart, settlement, drafts, {
    posted: Boolean(receipt.invoiceTemplateProps.savedSale),
    pending: save.pending,
  });

  return (
    <POSSaleGate
      posUser={posUser}
      editVoucherId={editVoucherId}
      location={location}
      locationsLoading={session.locationsLoading}
      inventoryError={inventory.error}
      onRetryInventory={inventory.refetch}
    >
      <POSSaleView
        header={{
          editVoucherId,
          showPosImport: !posUser || Boolean(session.companySettings?.posExcelImportEnabled),
          onImportClick: () => session.navigate("/pos-import"),
          onShowStockReport: stockReport.open,
          exports: { ...exports, onTransaction: posTransactionExportAction(session, cart, currency) },
          save,
          drafts: drafts.header,
        }}
        settings={{ sale, location, settlement }}
        goldenCoast={session.goldenCoast}
        desktop={{ ...grid.desktop, inventoryLoading: inventory.loading, cart }}
        mobile={{
          sale,
          location,
          settlement,
          lines: grid.lines,
          cart,
          mobileSearchInputRef: grid.mobileSearchInputRef,
          save,
          formatDisplayAmount: grid.formatAmount,
        }}
        dialogs={
          <>
            <ZeroStockAlertDialog {...zeroStock.dialogProps} />
            <PosDraftsDialog {...drafts.dialogProps} />
            <PrintInvoiceDialog {...receipt.dialogProps} />
            <LocationStockReportDialog {...stockReport.dialogProps} />
            <PosStockPrintTemplate {...stockReport.templateProps} />
            <InvoiceTemplate
              {...receipt.invoiceTemplateProps}
              printUserName={posUser?.fullName || session.authUser?.fullName || "User"}
              selectedCompany={{ name: session.companyName }}
              exchangeRate={currency.exchangeRate}
              fmtPrint={(v) => String(v)}
              fmtPrintCurrency={(v) => String(v)}
            />
          </>
        }
      />
    </POSSaleGate>
  );
}

/** Edit mode: select the voucher's location, fill the lines once, infer the payment type. */
function usePosEditHydration(
  session: PosSaleSession,
  settlement: PosSettlement,
  cart: PosCart,
  currency: PosSaleCurrency
) {
  const { locations: location, posUser } = session;
  usePosEditVoucherHydration({
    editVoucherId: session.editVoucherId,
    activeCurrency: currency.activeCurrency,
    displayExchangeRate: currency.exchangeRate,
    editVoucher: session.editVoucher,
    editVoucherViewEntries: session.editVoucherViewEntries,
    allLocations: location.all,
    posAssignedLocations: location.assigned,
    posUser,
    posSelectedLocation: location.posSelected,
    setPosSelectedLocation: location.selectForPos,
    allLedgerAccounts: settlement.allLedgerAccounts,
    selectedLocation: posUser ? null : location.active,
    setSelectedLocation: location.selectForAdmin,
    setRows: cart.setRows,
    setNotes: cart.setNotes,
    setSaleDate: settlement.setSaleDate,
    setPaymentAccountType: settlement.setPaymentAccountType,
    setPaymentAccountId: settlement.setPaymentAccountId,
    setIsCreditSale: settlement.setIsCreditSale,
    setSelectedCustomerId: settlement.setSelectedCustomerId,
  });
}

function posTransactionExportAction(session: PosSaleSession, cart: PosCart, currency: PosSaleCurrency) {
  const { editVoucherId, editVoucher, toast } = session;
  const canExportTransaction = editVoucherId && hasRolePermission(session.authUser?.role, "system.admin");
  return canExportTransaction
    ? () =>
        void exportPosTransaction({
          rows: cart.rows,
          toast,
          editVoucher,
          editVoucherId,
          currencyCode: currency.activeCurrency,
          exchangeRate: currency.exchangeRate,
        })
    : undefined;
}
