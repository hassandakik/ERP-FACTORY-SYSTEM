// Edit-voucher hydration for the ERP POS page.
//
// Holds the effects that, when POS is opened to edit an existing sale voucher,
// (1) select the voucher's location, (2) populate rows / notes / date once per
// edit session and (3) infer the payment account type from the debit entry.
// Called by the POS sale composition root (POS.tsx).
import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import type {
  LedgerPickerAccount,
  Location,
  PosEditVoucher,
  PosViewEntry,
  SaleRow,
} from "./pos-components/posTypes";
import {
  applyCorrectionPayment,
  applyLedgerDebitPayment,
  editSaleIsCredit,
  hasNoEditLines,
  resolveEditSalesItems,
} from "./posEditVoucherHydrationParts";
import type { AuthMe } from "@shared/apiTypes";
import { hydratePosEditRows } from "./posEditVoucherRows";

export interface UsePosEditVoucherHydrationArgs {
  setRows: Dispatch<SetStateAction<SaleRow[]>>;
  setNotes: (notes: string) => void;
  setSaleDate: (date: string) => void;
  setPaymentAccountType: (type: "bank" | "cash" | "credit") => void;
  setPaymentAccountId: (id: string | null) => void;
  setIsCreditSale: (credit: boolean) => void;
  setSelectedCustomerId: (id: string) => void;
  editVoucher?: PosEditVoucher | null;
  editVoucherViewEntries: PosViewEntry[];
  allLocations: Location[];
  posAssignedLocations: Location[];
  allLedgerAccounts: LedgerPickerAccount[];
  /** The app-wide location (admin users). */
  selectedLocation: { id: number } | null;
  setSelectedLocation: (location: Location) => void;
  editVoucherId?: string;
  /** Currency the grid shows; a Kwacha sale can be viewed in USD. Defaults to the sale's own. */
  activeCurrency?: string;
  /** Current display quote for USD-origin sales only. */
  displayExchangeRate?: number | null;
  posUser?: AuthMe | null;
  posSelectedLocation: Location | null;
  setPosSelectedLocation: (location: Location) => void;
}

export function usePosEditVoucherHydration({
  editVoucherId,
  activeCurrency,
  displayExchangeRate,
  editVoucher,
  editVoucherViewEntries,
  allLocations,
  posAssignedLocations,
  posUser,
  posSelectedLocation,
  setPosSelectedLocation,
  allLedgerAccounts,
  selectedLocation,
  setSelectedLocation,
  setRows,
  setNotes,
  setSaleDate,
  setPaymentAccountType,
  setPaymentAccountId,
  setIsCreditSale,
  setSelectedCustomerId,
}: UsePosEditVoucherHydrationArgs) {
  // Read at hydration time only; later USD/ZMW switches convert the rows.
  const activeCurrencyRef = useRef(activeCurrency);
  activeCurrencyRef.current = activeCurrency;
  const displayRateRef = useRef(displayExchangeRate);
  displayRateRef.current = displayExchangeRate;
  // Select the ORIGINAL sale location. POS users only receive their assigned
  // locations, so allLocations is intentionally empty for those users.
  useEffect(() => {
    if (!editVoucherId || !editVoucher?.locationId) return;
    const locations = posUser ? posAssignedLocations : allLocations;
    const voucherLocation = locations.find((loc) => loc.id === editVoucher.locationId);
    if (!voucherLocation) return; // The server still enforces location access.
    if (posUser) {
      if (posSelectedLocation?.id !== voucherLocation.id) setPosSelectedLocation(voucherLocation);
    } else if (selectedLocation?.id !== voucherLocation.id) {
      setSelectedLocation(voucherLocation);
    }
  }, [
    editVoucherId,
    editVoucher?.locationId,
    posUser,
    posAssignedLocations,
    allLocations,
    posSelectedLocation?.id,
    selectedLocation?.id,
    setPosSelectedLocation,
    setSelectedLocation,
  ]);

  // Guard: rows + notes + date are only populated ONCE per edit session.
  // Without this, any dependency change (e.g. allLedgerAccounts re-fetching on
  // window focus) would call setRows() again and wipe the user's in-progress edits.
  const editRowsInitRef = useRef<string | null>(null);

  // Effect 1: Populate rows / notes / date from the voucher — runs once.
  useEffect(() => {
    if (!editVoucherId) {
      editRowsInitRef.current = null;
      return;
    }
    if (editRowsInitRef.current === editVoucherId) return; // never overwrite in-progress edits

    const resolvedItems = resolveEditSalesItems(editVoucher, editVoucherViewEntries);
    if (!editVoucher || hasNoEditLines(editVoucher, resolvedItems)) return;

    const newRows = hydratePosEditRows(editVoucher, resolvedItems, {
      display: activeCurrencyRef.current,
      quote: displayRateRef.current,
    });
    setRows(newRows);
    editRowsInitRef.current = editVoucherId;

    setNotes(editVoucher.description ?? "");
    if (editVoucher.voucherDate) setSaleDate(editVoucher.voucherDate);
    setIsCreditSale(editSaleIsCredit(editVoucher));
  }, [editVoucherId, editVoucher, editVoucherViewEntries, setRows, setNotes, setSaleDate, setIsCreditSale]);

  // Effect 2: Detect payment account type once ledger accounts are available.
  // This is separate from Effect 1 so that ledger-account re-fetches never
  // reset the rows the user is actively editing.
  useEffect(() => {
    if (!editVoucher) return;
    const setters = { setPaymentAccountType, setPaymentAccountId, setIsCreditSale, setSelectedCustomerId };
    if (editVoucher.closedPosPriceCorrection) {
      applyCorrectionPayment(editVoucher.closedPosPriceCorrection, setters);
      return;
    }
    if (!editVoucher.entries || editVoucher.entries.length === 0) return;

    const debitEntry = editVoucher.entries.find((e) => parseFloat(String(e.debitAmount || "0")) > 0);
    if (!debitEntry) return;

    if (debitEntry.bankAccountId) {
      setPaymentAccountType("bank");
      setPaymentAccountId(String(debitEntry.bankAccountId));
      setIsCreditSale(false);
    } else if (debitEntry.ledgerAccountId) {
      applyLedgerDebitPayment(debitEntry, allLedgerAccounts, setters);
    }
  }, [
    editVoucher,
    allLedgerAccounts,
    setPaymentAccountType,
    setPaymentAccountId,
    setIsCreditSale,
    setSelectedCustomerId,
  ]);
}
