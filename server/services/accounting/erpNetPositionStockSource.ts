import { db } from "../../db";
import { companyStockValue, companyStockValuation, companyStockValuationAsOf } from "../inventory/stock-valuation/stockValuation";
import { roundCents, toMoney } from "../../lib/money";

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
): Promise<{ value: number; source: ErpStockSource }> {
  if (retailStock != null) return { value: retailStock.value, source: "retail-projection" };
  if (ledgerStock) return { value: 0, source: "ledger" };
  if (financialErpValue) {
    const valuation = asOf
      ? await companyStockValuationAsOf(db, companyId, asOf)
      : await companyStockValuation(db, companyId);
    // Financial inventory must retain the signed item-level cost basis,
    // including provisional shortages and zero-quantity valuation residues.
    // Physical stock reports still use the positive-only stock value.
    // Unitemized legacy reversal evidence also describes rewritten documents;
    // don't reverse the same sale or adjustment twice. New edit residuals
    // are itemized in the movement evidence and are already in these rows.
    const value = roundCents(toMoney(valuation.subLedgerTotal).minus(valuation.excluded.unitemizedMovementValue));
    return { value, source: "erp-location-inventory" };
  }
  return { value: await readErpLocationStock(companyId, asOf), source: "erp-location-inventory" };
}
