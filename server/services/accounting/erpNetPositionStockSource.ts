import { db } from "../../db";
import { toMoney } from "../../lib/money";
import { companyStockValue, companyStockValuation, companyStockValuationAsOf } from "../inventory/stock-valuation/stockValuation";
import { financialErpStockValue } from "@shared/financialErpStockValue";

export type ErpStockSource = "retail-projection" | "ledger" | "erp-location-inventory";

export async function readErpLocationStock(companyId: number, asOf: string | null | undefined): Promise<number> {
  return Number(await companyStockValue(db, companyId, asOf));
}

/**
 * Resolve one stock-in-hand contribution. A zero Retail value is authoritative;
 * never fall through to ERP inventory or count the ledger stock a second time.
 * The caller still owns its existing rounding and presentation rules.
 */
export async function resolveErpNetPositionStock(
  companyId: number,
  asOf: string | null | undefined,
  ledgerStock: boolean,
  retailStock: { value: number } | null | undefined,
  financialErpValue = false
): Promise<{ value: number; source: ErpStockSource; excludedAnomalyValue?: number }> {
  if (retailStock != null) return { value: retailStock.value, source: "retail-projection" };
  if (ledgerStock) return { value: 0, source: "ledger" };
  if (financialErpValue) {
    const valuation = asOf
      ? await companyStockValuationAsOf(db, companyId, asOf)
      : await companyStockValuation(db, companyId);
    // A shortage is a signed provisional cost, not an owned positive asset.
    // Zero-quantity and wrong-sign residues are not inventory assets.
    // Rewritten documents already carry their current booked issue; unitemized
    // old edit evidence must not be reversed a second time here.
    const value = financialErpStockValue(valuation);
    return { value, source: "erp-location-inventory", excludedAnomalyValue: toMoney(valuation.excluded.shortRowValue).plus(valuation.excluded.negativeValue).toNumber() };
  }
  return { value: await readErpLocationStock(companyId, asOf), source: "erp-location-inventory" };
}
