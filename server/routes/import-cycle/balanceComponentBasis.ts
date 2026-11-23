// Extracted from ./balance.ts
const LEDGER = "ledger";
const OPERATIONAL = "operational (memo)";
const MEMO_ONLY = "memo, not in the formula";
/** The basis of each import-cycle component (wave 17 A). */
export const IMPORT_CYCLE_COMPONENT_BASIS: Readonly<Record<string, string>> = {
  supplierBalance: LEDGER,
  stockOtwValue: OPERATIONAL,
  dutyAgentBalance: LEDGER,
  transporterAgentBalance: LEDGER,
  loansBalance: LEDGER,
  cashBalance: LEDGER,
  bankBalance: LEDGER,
  assetBalance: LEDGER,
  directExpenseBalance: `${LEDGER}; ${MEMO_ONLY}`,
  indirectExpenseBalance: LEDGER,
  generalExpenseBalance: `${LEDGER}; ${MEMO_ONLY}`,
  governmentTaxesBalance: LEDGER,
  incomeBalance: LEDGER,
  liabilityBalance: LEDGER,
  profitBalance: LEDGER,
  equityTransactionBalance: LEDGER,
  apTransactionBalance: LEDGER,
  stockOnFloorValue: OPERATIONAL,
  cogsBalance: OPERATIONAL,
  consumptionBalance: `${OPERATIONAL}; ${MEMO_ONLY}`,
  productionBalance: `${OPERATIONAL}; ${MEMO_ONLY}`,
  payrollExpenseBalance: LEDGER,
  salaryAdvancesBalance: `${OPERATIONAL}; ${MEMO_ONLY}`,
  payrollLiabilitiesBalance: LEDGER,
  openingBalanceEquity: LEDGER,
  openingStockValue: OPERATIONAL,
};
