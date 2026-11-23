// Extracted from ./registerPosImportRoutes.ts
import { assertZmwImportPrices, resolveLockedZmwPosCurrency } from "../services/pos/posZmwRatePolicy";
import { toInventoryDecimal } from "../lib/inventoryMath";
import { storage } from "../storage";
import { validateHistoricalRate } from "../services/accounting/currencyAmounts";
import type { Request, Response } from "express";

export async function handlePostPosImportImportStep1(req: Request, res: Response) {
  if (!req.session.currentCompanyId)
    return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
  const { locationId, saleDate, items, cashAccountId, currency, exchangeRate } = req.body;
  if (!locationId || !saleDate || !items || !Array.isArray(items) || !cashAccountId) {
    return { done: true as const, value: res.status(400).json({ message: "Missing required fields" }) };
  }

  const location = await storage.getLocationById(locationId);
  if (!location || location.companyId !== req.session.currentCompanyId) {
    return { done: true as const, value: res.status(400).json({ message: "Location not found" }) };
  }

  const cashAccount = await storage.getLedgerAccountById(cashAccountId);
  if (!cashAccount || cashAccount.companyId !== req.session.currentCompanyId) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid cash account" }) };
  }

  const lockedPosCurrency = await resolveLockedZmwPosCurrency(
    req.session.currentCompanyId,
    saleDate,
    currency,
    exchangeRate
  );
  assertZmwImportPrices(items, lockedPosCurrency);
  // Non-USD sales must carry native-currency amounts and a locked rate
  // on both voucher entries. Previously this covered only ZMW; CFA POS
  // imports therefore failed centrally for every location.
  const nativeRate =
    lockedPosCurrency.currency === "USD"
      ? null
      : validateHistoricalRate(
          lockedPosCurrency.exchangeRate,
          `${lockedPosCurrency.currency} POS import exchange rate`
        );
  const usdTimesRate = (total: string) =>
    nativeRate
      ? {
          currency: lockedPosCurrency.currency,
          amount: toInventoryDecimal(total)
            .mul(nativeRate.toFixed())
            .toFixed(lockedPosCurrency.currency === "ZMW" ? 6 : 2),
          rate: nativeRate.toFixed(),
        }
      : null;

  const salesRevenueAccount = await storage.getOrCreateLedgerAccount({
    companyId: req.session.currentCompanyId!,
    code: "SALES_REV",
    name: "Sales Revenue",
    accountType: "Income",
    subType: "Direct Income",
    openingBalance: "0",
    openingBalanceSide: "Cr",
    active: true,
  });

  await storage.getOrCreateLedgerAccount({
    companyId: req.session.currentCompanyId!,
    code: "COGS",
    name: "Cost of Goods Sold",
    accountType: "Expense",
    subType: "Direct Expense",
    openingBalance: "0",
    openingBalanceSide: "Dr",
    active: true,
  });
  return {
    done: false as const,
    locationId,
    saleDate,
    items,
    cashAccountId,
    location,
    lockedPosCurrency,
    nativeRate,
    usdTimesRate,
    salesRevenueAccount,
  };
}
