// Pure pieces of usePosEditVoucherHydration: which stored lines an edit
// starts from, and how the original payment is restored on the form.
import type {
  LedgerPickerAccount,
  PosEditSalesItem,
  PosEditVoucher,
  PosEditVoucherEntry,
  PosViewEntry,
} from "./pos-components/posTypes";

export interface PosEditPaymentSetters {
  setPaymentAccountType: (type: "bank" | "cash" | "credit") => void;
  setPaymentAccountId: (id: string | null) => void;
  setIsCreditSale: (credit: boolean) => void;
  setSelectedCustomerId: (id: string) => void;
}

function viewEntryToSalesItem(e: PosViewEntry): PosEditSalesItem {
  const item = {
    id: e.id,
    stockItemId: e.stockItemId,
    stockItemName: e.stockItemName || e.accountName || "",
    stockItemCode: e.stockItemCode || e.accountCode || "",
    quantity: e.quantity,
    sellingPrice: e.rate ?? e.sellingPrice ?? "0",
    totalSales: e.totalAmount ?? e.totalSales ?? e.creditAmount ?? "0",
    costPrice: e.costPrice,
    configuredPrice: e.configuredPrice,
  };
  return item;
}

/** A closed-period correction edits its reviewed lines. Otherwise the primary
 * source is salesItems attached to the voucher object, with the view-entries
 * endpoint as fallback (populated when salesItems is missing from the voucher). */
export function resolveEditSalesItems(
  editVoucher: PosEditVoucher | null | undefined,
  editVoucherViewEntries: PosViewEntry[]
): PosEditSalesItem[] {
  return (
    editVoucher?.closedPosPriceCorrection?.lines ??
    (Array.isArray(editVoucher?.salesItems) && editVoucher.salesItems.length > 0
      ? editVoucher.salesItems
      : (editVoucherViewEntries ?? []).filter((e) => e.isStockItem || e.stockItemId).map(viewEntryToSalesItem))
  );
}

/** No lines to load, unless a cancelled correction is being reviewed. */
export function hasNoEditLines(editVoucher: PosEditVoucher, items: PosEditSalesItem[]) {
  return items.length === 0 && !editVoucher.closedPosPriceCorrection?.cancelled;
}

export function editSaleIsCredit(editVoucher: PosEditVoucher) {
  return Boolean(editVoucher.closedPosPriceCorrection?.isCreditSale ?? editVoucher.isCreditSale);
}

/** A closed-period correction keeps the payment it was reviewed with. */
export function applyCorrectionPayment(
  corrected: NonNullable<PosEditVoucher["closedPosPriceCorrection"]>,
  setters: PosEditPaymentSetters
) {
  const payment = corrected.payment;
  const id = payment.bankAccountId ?? payment.ledgerAccountId ?? payment.customerId;
  setters.setPaymentAccountType(corrected.isCreditSale ? "credit" : payment.bankAccountId ? "bank" : "cash");
  setters.setPaymentAccountId(id == null ? null : String(id));
  setters.setIsCreditSale(corrected.isCreditSale);
  if (corrected.isCreditSale && id != null) setters.setSelectedCustomerId(String(id));
}

/** The debit entry is posted to a ledger account: a cash account, a customer, or (when the account is not
 * loaded) whatever the narration says. */
export function applyLedgerDebitPayment(
  debitEntry: PosEditVoucherEntry,
  allLedgerAccounts: LedgerPickerAccount[],
  setters: PosEditPaymentSetters
) {
  const { setPaymentAccountType, setPaymentAccountId, setIsCreditSale, setSelectedCustomerId } = setters;
  const ledgerAccount = allLedgerAccounts.find((acc) => acc.id === debitEntry.ledgerAccountId);
  if (ledgerAccount) {
    if (ledgerAccount.accountType === "Cash") {
      setPaymentAccountType("cash");
      setPaymentAccountId(String(debitEntry.ledgerAccountId));
      setIsCreditSale(false);
    } else {
      setPaymentAccountType("credit");
      setPaymentAccountId(String(debitEntry.ledgerAccountId));
      setIsCreditSale(true);
      setSelectedCustomerId(String(debitEntry.ledgerAccountId));
    }
  } else {
    const isCreditSaleEntry = debitEntry.narration?.includes("Credit Sale");
    if (isCreditSaleEntry) {
      setPaymentAccountType("credit");
      setIsCreditSale(true);
      setSelectedCustomerId(String(debitEntry.ledgerAccountId));
    } else {
      setPaymentAccountType("cash");
      setIsCreditSale(false);
    }
    setPaymentAccountId(String(debitEntry.ledgerAccountId));
  }
}
