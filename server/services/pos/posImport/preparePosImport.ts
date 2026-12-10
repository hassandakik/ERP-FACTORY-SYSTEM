// POS Excel import (POST /api/pos-import/import): check the request and resolve
// what the sale posts against. A refusal is thrown as HttpError(400).
import type { Request } from "express";
import { assertZmwImportPrices, resolveLockedZmwPosCurrency } from "../posZmwRatePolicy";
import { toInventoryDecimal } from "../../../lib/inventoryMath";
import { HttpError } from "../../../lib/httpHandlers";
import { storage } from "../../../storage";
import { validateHistoricalRate } from "../../accounting/currencyAmounts";

/** The validated import request body. */
export type PosImportBody = Request["body"];

/** A checked import: its location, cash account, locked currency/rate and revenue account. */
export type PreparedPosImport = Awaited<ReturnType<typeof preparePosImport>>;

export async function preparePosImport({ companyId, body }: { companyId: number | undefined; body: PosImportBody }) {
  if (!companyId) throw new HttpError(400, "No company selected");
  const { locationId, saleDate, items, cashAccountId, currency, exchangeRate } = body;
  if (!locationId || !saleDate || !items || !Array.isArray(items) || !cashAccountId) {
    throw new HttpError(400, "Missing required fields");
  }

  const location = await storage.getLocationById(locationId);
  if (!location || location.companyId !== companyId) throw new HttpError(400, "Location not found");

  const cashAccount = await storage.getLedgerAccountById(cashAccountId);
  if (!cashAccount || cashAccount.companyId !== companyId) throw new HttpError(400, "Invalid cash account");

  const lockedPosCurrency = await resolveLockedZmwPosCurrency(companyId, saleDate, currency, exchangeRate);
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
    companyId,
    code: "SALES_REV",
    name: "Sales Revenue",
    accountType: "Income",
    subType: "Direct Income",
    openingBalance: "0",
    openingBalanceSide: "Cr",
    active: true,
  });

  await storage.getOrCreateLedgerAccount({
    companyId,
    code: "COGS",
    name: "Cost of Goods Sold",
    accountType: "Expense",
    subType: "Direct Expense",
    openingBalance: "0",
    openingBalanceSide: "Dr",
    active: true,
  });
  return {
    companyId,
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
