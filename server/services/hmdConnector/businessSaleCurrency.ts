import { companies, exchangeRates } from "@shared/schema";
import { eq } from "drizzle-orm";
import { exactCfaSaleAmounts } from "@shared/posCfaMoney";
import { assertZmwImportPrices } from "../pos/posZmwRatePolicy";
import { validateHistoricalRate } from "../accounting/currencyAmounts";
import { recordedExchangeRateFilter, recordedExchangeRateOrder } from "../accounting/recordedExchangeRateQuery";
import { toInventoryDecimal } from "../../lib/inventoryMath";
import { SecurityFault } from "hmd-system-connector/security";
import type { connectorTransaction } from "./connectorTransaction";

type Tx = ReturnType<typeof connectorTransaction>;
type ImportItem = { rate: string; quantity: number; originalCurrencyRate?: string };
function refuse(): never {
  throw new SecurityFault("approval_conflict");
}
async function currencyRate(tx: Tx, companyId: number, saleDate: string, currency: string, rate?: string) {
  if (currency === "USD") {
    if (rate !== undefined) refuse();
    return null;
  }
  const [company] = await tx.select().from(companies).where(eq(companies.id, companyId)).for("share");
  if (company?.baseCurrency !== "USD" || company.displayCurrency !== currency || !rate) refuse();
  const [row] = await tx
    .select()
    .from(exchangeRates)
    .where(recordedExchangeRateFilter({ companyId, fromCurrency: "USD", toCurrency: currency, asOf: saleDate }))
    .orderBy(recordedExchangeRateOrder())
    .limit(1)
    .for("share");
  if (!row || !validateHistoricalRate(row.rate, "POS import").eq(rate)) refuse();
  return validateHistoricalRate(row.rate, "POS import");
}
export async function importCurrency(
  tx: Tx,
  companyId: number,
  saleDate: string,
  items: ImportItem[],
  input: { currency?: string; exchangeRate?: string }
) {
  const currency = input.currency ?? "USD";
  const nativeRate = await currencyRate(tx, companyId, saleDate, currency, input.exchangeRate);
  const lockedPosCurrency = { currency, exchangeRate: nativeRate?.toFixed() ?? null };
  if (currency === "USD" && items.some((i) => i.originalCurrencyRate !== undefined)) refuse();
  assertZmwImportPrices(items, lockedPosCurrency);
  if (
    currency === "CDF" &&
    items.some(
      (i) =>
        i.originalCurrencyRate !== undefined &&
        (!/^\d+(\.\d{1,2})?$/.test(i.originalCurrencyRate) ||
          !toInventoryDecimal(i.rate)
            .mul(nativeRate?.toFixed() ?? "0")
            .toDecimalPlaces(2)
            .eq(i.originalCurrencyRate))
    )
  )
    refuse();
  const cfa = currency === "CFA" ? exactCfaSaleAmounts(items, nativeRate?.toFixed()) : null;
  if (currency === "CFA" && !cfa) refuse();
  const usdTimesRate = (total: string) =>
    nativeRate
      ? {
          currency,
          amount: toInventoryDecimal(total)
            .mul(nativeRate.toFixed())
            .toFixed(currency === "ZMW" ? 6 : 2),
          rate: nativeRate.toFixed(),
        }
      : null;
  return { lockedPosCurrency, nativeRate, usdTimesRate, cfa };
}
