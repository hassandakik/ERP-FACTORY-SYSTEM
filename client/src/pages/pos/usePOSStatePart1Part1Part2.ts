// Extracted from ./POSUsePOSStatePart1Part1.ts
import { useEffect, useRef } from "react";
import { type Currency } from "@/contexts/CurrencyContext";
import { isSupportedAccountingCurrency } from "@shared/currencyCatalog";
import type { usePOSStatePart1Part1Part1 } from "./usePOSStatePart1Part1Part1";

export function usePOSStatePart1Part1Part2({
  editVoucherId,
  editVoucher,
  displayCurrency,
  selectedCurrency,
  datedZmwRate,
  isFetchingDatedZmwRate,
  dailyExchangeRate,
  selectedCompany,
  setRows,
  posUser,
  authUser,
  isSpCompany,
  setIsCreditSale,
  autoSaveStateRef,
  activeLocation,
  rows,
  notes,
  isCreditSale,
  paymentAccountType,
  paymentAccountId,
  selectedCustomerId,
  currentDraftId,
}: Pick<
  ReturnType<typeof usePOSStatePart1Part1Part1>,
  | "editVoucherId"
  | "editVoucher"
  | "displayCurrency"
  | "selectedCurrency"
  | "datedZmwRate"
  | "isFetchingDatedZmwRate"
  | "dailyExchangeRate"
  | "selectedCompany"
  | "setRows"
  | "posUser"
  | "authUser"
  | "isSpCompany"
  | "setIsCreditSale"
  | "autoSaveStateRef"
  | "activeLocation"
  | "rows"
  | "notes"
  | "isCreditSale"
  | "paymentAccountType"
  | "paymentAccountId"
  | "selectedCustomerId"
  | "currentDraftId"
>) {
  const editedCurrency = editVoucherId && editVoucher?.currency;
  // A Kwacha or CFA sale being edited follows the header currency switch as a
  // view of the same sale; it is still saved in its own currency at its locked rate.
  const editingLocalSale = (editedCurrency === "ZMW" || editedCurrency === "CFA") && editedCurrency === displayCurrency;
  const activeCurrency: Currency = editingLocalSale
    ? selectedCurrency
    : displayCurrency
      ? (editedCurrency === displayCurrency || editedCurrency === "USD") &&
        typeof editedCurrency === "string" &&
        isSupportedAccountingCurrency(editedCurrency)
        ? editedCurrency
        : selectedCurrency
      : "USD";
  const editLockedRate = editVoucherId && editVoucher?.exchangeRate ? Number(editVoucher.exchangeRate) : null;
  const approvedZmwRate = displayCurrency === "ZMW" && !editVoucherId ? Number(datedZmwRate?.rate) : null;
  const exchangeRate =
    displayCurrency === "ZMW"
      ? editVoucherId
        ? editLockedRate && editLockedRate > 0
          ? editLockedRate
          : null
        : !isFetchingDatedZmwRate && approvedZmwRate && Number.isFinite(approvedZmwRate) && approvedZmwRate > 0
          ? approvedZmwRate
          : null
      : editingLocalSale && editLockedRate && editLockedRate > 0
        ? editLockedRate // a CFA sale is edited at the rate it was sold at, never today's
        : dailyExchangeRate;

  // Keep a line's display price and canonical USD rate synchronized when
  // switching USD/ZMW or selecting a different sale date. A date change while
  // entering K preserves the typed K price and recalculates its USD equivalent.
  // Do not reinterpret the rows until a valid dated FX rate has resolved.
  const lastDisplayedFx = useRef<{ companyId: number; currency: Currency; rate: number | null } | null>(null);
  useEffect(() => {
    if ((editVoucherId && !editingLocalSale) || !selectedCompany?.id) return;
    if (activeCurrency !== "USD" && (!exchangeRate || !Number.isFinite(exchangeRate))) return;
    const next = { companyId: selectedCompany.id, currency: activeCurrency, rate: exchangeRate };
    const old = lastDisplayedFx.current;
    if (!old || old.companyId !== next.companyId) {
      lastDisplayedFx.current = next;
      return;
    }
    if (old.currency === next.currency && old.rate === next.rate) return;
    setRows((oldRows) =>
      oldRows.map((row) => {
        if (!row.stockItemId || !Number.isFinite(row.rateUSD)) return row;
        const newUsd = old.currency === next.currency && next.currency !== "USD" ? row.rate / next.rate! : row.rateUSD;
        const displayRate =
          next.currency === "USD"
            ? editVoucherId
              ? Number(newUsd.toFixed(2))
              : newUsd
            : next.currency === "CFA" && !editVoucherId
              ? Math.round(newUsd * next.rate!)
              : Number((newUsd * next.rate!).toFixed(2));
        return { ...row, rateUSD: newUsd, rate: displayRate, amount: Number((row.quantity * displayRate).toFixed(2)) };
      })
    );
    lastDisplayedFx.current = next;
  }, [activeCurrency, exchangeRate, editVoucherId, editingLocalSale, selectedCompany?.id, setRows]);

  // POS view-only is a real write boundary, not just a server-side fallback.
  // Keep every client mutation path quiet so expected denials do not become
  // repeated production ERROR logs.
  const posWritesDisabled = posUser?.posViewOnly === true || authUser?.posViewOnly === true;

  // Supplier Partner sales support cash or bank settlement, same as normal
  // ERP POS — but never credit: /api/sp/sales has no credit-sale support.
  // Enforce only the credit restriction in state (not just hidden UI) so a
  // lingering credit toggle from a prior company can never leak through.
  useEffect(() => {
    if (!isSpCompany) return;
    setIsCreditSale(false);
  }, [isSpCompany, setIsCreditSale]);

  // Keep autoSaveStateRef in sync
  autoSaveStateRef.current.activeLocation = activeLocation;
  autoSaveStateRef.current.rows = rows;
  autoSaveStateRef.current.notes = notes;
  autoSaveStateRef.current.isCreditSale = isCreditSale;
  autoSaveStateRef.current.paymentAccountType = paymentAccountType;
  autoSaveStateRef.current.paymentAccountId = paymentAccountId;
  autoSaveStateRef.current.selectedCustomerId = selectedCustomerId;
  autoSaveStateRef.current.currentDraftId = currentDraftId;
  return { activeCurrency, exchangeRate, posWritesDisabled };
}
