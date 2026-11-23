// Extracted from ./balance.ts
import type Decimal from "decimal.js";
import { MoneyDecimal, sumMoney } from "../../lib/money";
import { IMPORT_CYCLE_COMPONENT_BASIS } from "./balanceComponentBasis";

/** Every import-cycle component, exact, before rounding for the response. */
export type ImportCycleBalanceComponents = {
  supplierBalance: Decimal;
  stockOtwValue: Decimal;
  dutyAgentBalance: Decimal;
  transporterAgentBalance: Decimal;
  loansBalance: Decimal;
  cashBalance: Decimal;
  bankBalance: Decimal;
  assetBalance: Decimal;
  directExpenseBalance: Decimal;
  indirectExpenseBalance: Decimal;
  generalExpenseBalance: Decimal;
  governmentTaxesBalance: Decimal;
  incomeBalance: Decimal;
  liabilityBalance: Decimal;
  profitBalance: Decimal;
  equityTransactionBalance: Decimal;
  apTransactionBalance: Decimal;
  stockOnFloorValue: Decimal;
  cogsBalance: Decimal;
  consumptionBalance: Decimal;
  productionBalance: Decimal;
  payrollExpenseBalance: Decimal;
  salaryAdvancesBalance: Decimal;
  payrollLiabilitiesBalance: Decimal;
  openingBalanceEquity: Decimal;
  openingStockValue: Decimal;
};

/** Nets the components (formula below) and shapes the endpoint's response body. */
export function buildImportCycleBalanceResult({
  supplierBalance,
  stockOtwValue,
  dutyAgentBalance,
  transporterAgentBalance,
  loansBalance,
  cashBalance,
  bankBalance,
  assetBalance,
  directExpenseBalance,
  indirectExpenseBalance,
  generalExpenseBalance,
  governmentTaxesBalance,
  incomeBalance,
  liabilityBalance,
  profitBalance,
  equityTransactionBalance,
  apTransactionBalance,
  stockOnFloorValue,
  cogsBalance,
  consumptionBalance,
  productionBalance,
  payrollExpenseBalance,
  salaryAdvancesBalance,
  payrollLiabilitiesBalance,
  openingBalanceEquity,
  openingStockValue,
}: ImportCycleBalanceComponents) {
  // Calculate the net balance:
  // Assets: Stock OTW + Cash + Bank + Stock on Floor + Asset accounts + Salary Advances
  // Operating Expenses: Indirect Expenses + Government Taxes + COGS (but NOT directExpenseBalance)
  // Liabilities + Income: Supplier Balance + Duty Agent + Transporter Agent + Loans + Liability accounts + Profit/Equity + Income + Payroll Liabilities
  // Net = (Assets + Operating Expenses) - (Liabilities + Income) (should be 0 when balanced)
  // NOTE: generalExpenseBalance (Purchases) is EXCLUDED because it double-counts with stockOnFloorValue
  //       When containers are offloaded, Purchases expense is debited AND Stock on Floor increases
  //       The inventory value already captures the cost of goods, so we don't add Purchases again
  // NOTE: directExpenseBalance (IMPORT_CHARGES like duties, transport) is EXCLUDED because:
  //       - These costs are capitalized into inventory value (stockOnFloorValue) during container offload
  //       - When offloading, the system: DR Duty Agent/Transporter Agent (creates liability)
  //         and those costs get added to inventory value via additionalCostPerBale
  //       - So stockOnFloorValue already includes these costs - adding directExpenseBalance would double-count
  //       - Office charges stored as Loans are also capitalized into inventory via additionalCostPerBale
  // NOTE: COGS from salesItems balances the inventory reduction when goods are sold
  // NOTE: Production and Consumption are EXCLUDED from the balance formula because:
  //       - Their effects are already reflected in stockOnFloorValue (inventory movements)
  //       - Production adds to inventory, Consumption removes from inventory
  //       - These movements are tracked in stockOnFloorValue via the inventory table
  //       - consumptionBalance/productionBalance are for diagnostic display only
  // Calculate precise discrepancy trace
  // Matches the exact formula used for netImportCycleBalance:
  // Assets + Expenses - (Liabilities - OpeningBalanceEquity) = Net
  const traceAssetTotal = sumMoney([
    stockOtwValue, // Asset (debit) - containers in transit
    cashBalance, // Asset (debit) - cash on hand
    bankBalance, // Asset (debit) - bank balances
    stockOnFloorValue, // Asset - inventory at cost (includes ALL offload charges capitalized)
    assetBalance, // Asset accounts (properties, guarantees, receivables) and fixed assets
    // salaryAdvancesBalance is memo only: posted advances are in payrollLiabilitiesBalance.
  ]);
  // directExpenseBalance is EXCLUDED - already capitalized into stockOnFloorValue
  const traceExpenseTotal = sumMoney([
    indirectExpenseBalance, // Expense (debit) - operating expenses (includes PAYROLL_DEPOSIT_EXPENSE)
    payrollExpenseBalance, // Payroll/Salary expenses (Expense type) - worker salaries in import cycle
    governmentTaxesBalance, // Government Taxes (expense)
    cogsBalance, // COGS expense (debit) - balances inventory reduction on sales
  ]);
  // liabilitiesBeforeEquity is the raw sum, then we subtract openingBalanceEquity
  const traceLiabilitiesRaw = sumMoney([
    supplierBalance, // Liability (what we owe to suppliers)
    dutyAgentBalance, // Liability (what we owe to duty agents)
    transporterAgentBalance, // Liability (what we owe to transporters)
    loansBalance, // Liability (loans/borrowings - includes office charges)
    liabilityBalance, // Other Liability accounts
    profitBalance, // Profit/Equity (retained earnings)
    equityTransactionBalance, // Equity account transactions (capital injections, etc.)
    apTransactionBalance, // Accounts Payable transactions
    incomeBalance, // Income (sales revenue - credit)
    payrollLiabilitiesBalance, // Payroll Liabilities (what we owe employees)
  ]);
  // Opening Balance Equity (implicit capital from opening balances)
  const traceNetLiabilities = traceLiabilitiesRaw.minus(openingBalanceEquity);
  const netImportCycleBalance = traceAssetTotal.plus(traceExpenseTotal).minus(traceNetLiabilities);

  // The difference is reported, never plugged. This endpoint used to upsert
  // system_settings.equity_adjustment_<companyId> = -net on every read and then
  // report 0, which hid real ledger/sub-ledger differences (2026-10 accounting
  // audit). A read must not write, and an unexplained difference must stay
  // visible until it is investigated and corrected with a posted entry.
  const storedEquityAdjustment = new MoneyDecimal(0);
  const adjustedImportCycleBalance = netImportCycleBalance;

  // Round to the cent, halves toward +infinity as Math.round did.
  // T006: Threshold reduced from $5 to $0.01 — the $5 threshold was hiding real imbalances.
  // With T001/T002 preventing bad postings, accumulated errors should stay below $0.01.
  const ROUNDING_THRESHOLD = 0.01;
  let roundedBalance = adjustedImportCycleBalance.toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_CEIL).toNumber();
  if (Math.abs(roundedBalance) <= ROUNDING_THRESHOLD) {
    roundedBalance = 0;
  }

  // Create precision trace showing exact calculation
  const precisionTrace = {
    formula: "(Assets + Expenses) - (Liabilities - Opening Equity) = Net Balance",
    calculation: {
      assetTotal: {
        value: traceAssetTotal.toNumber(),
        breakdown: {
          stockOtwValue: stockOtwValue.toNumber(),
          cashBalance: cashBalance.toNumber(),
          bankBalance: bankBalance.toNumber(),
          stockOnFloorValue: stockOnFloorValue.toNumber(),
          assetBalance: assetBalance.toNumber(),
          salaryAdvancesBalance: salaryAdvancesBalance.toNumber(),
        },
      },
      expenseTotal: {
        value: traceExpenseTotal.toNumber(),
        breakdown: {
          indirectExpenseBalance: indirectExpenseBalance.toNumber(),
          payrollExpenseBalance: payrollExpenseBalance.toNumber(),
          governmentTaxesBalance: governmentTaxesBalance.toNumber(),
          cogsBalance: cogsBalance.toNumber(),
        },
      },
      liabilityTotal: {
        value: traceNetLiabilities.toNumber(),
        breakdown: {
          supplierBalance: supplierBalance.toNumber(),
          dutyAgentBalance: dutyAgentBalance.toNumber(),
          transporterAgentBalance: transporterAgentBalance.toNumber(),
          loansBalance: loansBalance.toNumber(),
          liabilityBalance: liabilityBalance.toNumber(),
          profitBalance: profitBalance.toNumber(),
          equityTransactionBalance: equityTransactionBalance.toNumber(),
          apTransactionBalance: apTransactionBalance.toNumber(),
          incomeBalance: incomeBalance.toNumber(),
          payrollLiabilitiesBalance: payrollLiabilitiesBalance.toNumber(),
          openingBalanceEquityOffset: openingBalanceEquity.toNumber(), // positive value that reduces liabilities
        },
      },
    },
    rawNetBalance: netImportCycleBalance.toNumber(),
    storedEquityAdjustment: storedEquityAdjustment.toNumber(),
    adjustedBalance: adjustedImportCycleBalance.toNumber(),
    finalRoundedBalance: roundedBalance,
    discrepancyExplanation: netImportCycleBalance.abs().greaterThan(0.01)
      ? `Unreconciled difference of ${netImportCycleBalance.toFixed(2)} between ledger and sub-ledger figures. It is not plugged; investigate it with the accounting integrity diagnostic.`
      : null,
  };

  const _result = {
    netImportCycleBalance: roundedBalance,
    components: {
      supplierBalance: supplierBalance.toNumber(),
      stockOtwValue: stockOtwValue.toNumber(),
      dutyAgentBalance: dutyAgentBalance.toNumber(),
      transporterAgentBalance: transporterAgentBalance.toNumber(),
      loansBalance: loansBalance.toNumber(),
      cashBalance: cashBalance.toNumber(),
      bankBalance: bankBalance.toNumber(),
      assetBalance: assetBalance.toNumber(),
      directExpenseBalance: directExpenseBalance.toNumber(),
      indirectExpenseBalance: indirectExpenseBalance.toNumber(),
      generalExpenseBalance: generalExpenseBalance.toNumber(),
      governmentTaxesBalance: governmentTaxesBalance.toNumber(),
      incomeBalance: incomeBalance.toNumber(),
      liabilityBalance: liabilityBalance.toNumber(),
      profitBalance: profitBalance.toNumber(),
      equityTransactionBalance: equityTransactionBalance.toNumber(),
      apTransactionBalance: apTransactionBalance.toNumber(),
      stockOnFloorValue: stockOnFloorValue.toNumber(),
      cogsBalance: cogsBalance.toNumber(),
      consumptionBalance: consumptionBalance.toNumber(),
      productionBalance: productionBalance.toNumber(),
      payrollExpenseBalance: payrollExpenseBalance.toNumber(),
      salaryAdvancesBalance: salaryAdvancesBalance.toNumber(),
      payrollLiabilitiesBalance: payrollLiabilitiesBalance.toNumber(),
      openingBalanceEquity: openingBalanceEquity.toNumber(),
      openingStockValue: openingStockValue.toNumber(),
    },
    // Wave 17 A: where each component comes from. "ledger": the balance
    // engine; "operational (memo)": an operational table, not a ledger
    // balance; "memo, not in the formula": shown for information only.
    componentBasis: IMPORT_CYCLE_COMPONENT_BASIS,
    precisionTrace,
  };
  return _result;
}
