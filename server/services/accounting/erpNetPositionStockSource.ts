import { db } from "../../db";
import { companyStockValue } from "../inventory/stock-valuation/stockValuation";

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
  retailStock: { value: number } | null | undefined
): Promise<{ value: number; source: ErpStockSource }> {
  if (retailStock != null) return { value: retailStock.value, source: "retail-projection" };
  if (ledgerStock) return { value: 0, source: "ledger" };
  return { value: await readErpLocationStock(companyId, asOf), source: "erp-location-inventory" };
}
