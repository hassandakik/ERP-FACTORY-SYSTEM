import type { CompanyStockValuation } from "../../inventory/stock-valuation/stockValuationHelpers";
import type { FactoryStockValuation } from "../perpetualInventory/factoryValuation";
import { D } from "./unifiedAccountingDashboardHelpers";

export function appendHistoricalWarning(
  asOfDate: string,
  businessDate: string,
  valuation: CompanyStockValuation,
  opWarnings: string[],
  ledgerActive: boolean
) {
  if (asOfDate < businessDate && !D(valuation.excluded.unitemizedMovementValue).isZero())
    opWarnings.push(
      `ERP historical inventory replay contains USD ${valuation.excluded.unitemizedMovementValue} of movements without stock-item attribution; GL-to-ERP cost reconciliation is withheld.`
    );
  if (asOfDate < businessDate)
    opWarnings.push(
      "Factory stock cost is today's current valuation, NOT the selected historical accounting date. Historical Factory management net position cannot be reconstructed reliably from this valuation. No combined ERP-plus-Factory historical management total is provided."
    );
  if (ledgerActive)
    opWarnings.push(
      "A company inventory cutover is active as of this date: inventory booked on GL is already included in recognized assets. Operational stock is NEVER added again."
    );
  else
    opWarnings.push(
      "This company has no active perpetual-inventory cutover at the selected date. Operational stock cost is an external management memo, NOT a posted asset on the financial balance sheet."
    );
}

export function appendUnvaluedWarning(
  stock: FactoryStockValuation,
  opWarnings: string[],
  valuation: CompanyStockValuation
) {
  if (stock.unvalued.length)
    opWarnings.push(
      `${stock.unvalued.length} Factory cost source(s) have no recorded USD cost; management totals are incomplete and must not be used for audited valuation.`
    );
  if (valuation.excluded.anomalousRows)
    opWarnings.push(
      `${valuation.excluded.anomalousRows} ERP inventory row(s) violate the recorded cost valuation policy.`
    );
}

export function describeValuation(
  factoryCode: boolean,
  stock: FactoryStockValuation,
  valuation: CompanyStockValuation,
  unitemizedHistoricalErpMovements: boolean
) {
  return factoryCode && stock.unvalued.length > 0
    ? "Factory stock contains unvalued cost sources"
    : !factoryCode && valuation.excluded.anomalousRows > 0
      ? "ERP inventory contains anomalous value rows"
      : unitemizedHistoricalErpMovements
        ? "Historical ERP movements lack stock-item attribution; exact reconciliation withheld"
        : "Recorded operational cost and posted stock asset as of report date";
}
