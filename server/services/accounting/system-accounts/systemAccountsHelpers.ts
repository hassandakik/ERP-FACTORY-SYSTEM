// Extracted from ./systemAccounts.ts
import { ACCOUNTING_CONTROL_ACCOUNTS } from "../unifiedAccountingFoundation";
import { type SystemAccountDefinition } from "./systemAccountsTypes";
import { PREPAID_EXPENSE_ACCOUNT } from "./prepaidExpenseSystemAccount";

export const SYSTEM_ACCOUNTS: readonly SystemAccountDefinition[] = [
  {
    code: "RETAINED_EARNINGS",
    name: "Retained Earnings",
    accountType: "Equity",
    required: true,
    purpose: "Receives the income-statement balances at a fiscal close.",
  },
  {
    code: "OPENING_BALANCE_EQUITY",
    name: "Opening Balance Equity",
    accountType: "Equity",
    required: true,
    purpose: "Counterpart of opening balances entered without an explicit contra account.",
  },
  // Phase 22 A, D3 (owner decision): the central posting engine posts the
  // base-currency remainder of per-line conversion here, so every voucher
  // balances exactly (services/accounting/engineRounding.ts).
  {
    code: "ROUNDING",
    name: "Rounding Differences",
    accountType: "Indirect Expense",
    required: true,
    purpose: "Base-currency rounding remainder of vouchers converted line by line (a credit balance is a gain).",
  },
  PREPAID_EXPENSE_ACCOUNT,
  {
    code: ACCOUNTING_CONTROL_ACCOUNTS.ERP.purchases,
    name: "Purchases",
    accountType: "Direct Expense",
    required: false,
    purpose: "Goods purchased (expensed).",
  },
  {
    code: "IMPORT_CHARGES",
    name: "Import Charges",
    accountType: "Direct Expense",
    required: false,
    purpose: "Import charges on purchases.",
  },
  {
    code: ACCOUNTING_CONTROL_ACCOUNTS.ERP.costOfSales,
    name: "Cost of Goods Sold",
    accountType: "Direct Expense",
    required: false,
    purpose: "Cost of goods sold.",
  },
  {
    code: ACCOUNTING_CONTROL_ACCOUNTS.ERP.inventory,
    name: "Inventory",
    accountType: "Asset",
    required: false,
    purpose: "Inventory control account.",
  },
  {
    code: ACCOUNTING_CONTROL_ACCOUNTS.ERP.goodsInTransit,
    name: "Goods in Transit",
    accountType: "Asset",
    required: false,
    purpose: "Purchased stock between the purchase posting and its receipt (perpetual inventory).",
  },
  {
    code: "FACTORY_PRODUCTION_BONUS_EXPENSE",
    name: "Production Bonus Expense",
    accountType: "Indirect Expense",
    required: false,
    purpose: "Direct Production Targets daily, weekly and manual worker bonus disbursements.",
  },
  // Wave 17 B: factory containers expensed before the cut-over and received after it.
  {
    code: ACCOUNTING_CONTROL_ACCOUNTS.FACTORY.goodsInTransit,
    name: "Factory Goods in Transit",
    accountType: "Asset",
    required: false,
    purpose:
      "Expensed cost of factory containers not yet received at the perpetual-inventory cut-over, cleared by their receipts.",
  },
  {
    code: ACCOUNTING_CONTROL_ACCOUNTS.FACTORY.rawMaterials,
    name: "Factory Raw Material Stock",
    accountType: "Asset",
    required: false,
    purpose: "Factory raw material on hand at landed cost (perpetual inventory).",
  },
  {
    code: ACCOUNTING_CONTROL_ACCOUNTS.FACTORY.workInProgress,
    name: "Factory Work in Progress",
    accountType: "Asset",
    required: false,
    purpose: "Raw material in open mix batches and bales awaiting pressing (perpetual inventory).",
  },
  {
    code: ACCOUNTING_CONTROL_ACCOUNTS.FACTORY.finishedGoods,
    name: "Factory Finished Goods",
    accountType: "Asset",
    required: false,
    purpose: "Bales in stock at their recorded cost (perpetual inventory).",
  },
  {
    code: ACCOUNTING_CONTROL_ACCOUNTS.FACTORY.productionVariance,
    name: "Production Cost Variance",
    accountType: "Direct Expense",
    required: false,
    purpose: "Difference between the raw-material cost consumed and the recorded cost of the bales produced.",
  },
  // Wave 11: the factory variance split by source. PRODUCTION_VARIANCE stays
  // for the remainder no source explains.
  {
    code: "FACTORY_WASTE_WRITE_OFF",
    name: "Factory Waste and Write-off",
    accountType: "Direct Expense",
    required: false,
    purpose: "Factory stock written off: waste, damaged or removed bales and raw material (perpetual inventory).",
  },
  {
    code: "FACTORY_REVALUATION",
    name: "Factory Stock Revaluation",
    accountType: "Direct Expense",
    required: false,
    purpose: "Re-costing of factory stock on hand: reviewed bale and mix re-costs (perpetual inventory).",
  },
  {
    code: "FACTORY_MATERIAL_PRICE_VARIANCE",
    name: "Factory Material Price Variance",
    accountType: "Direct Expense",
    required: false,
    purpose:
      "Difference between the material price (and currency rate) used and the landed cost (perpetual inventory).",
  },
  {
    code: "STOCK_ADJUSTMENT",
    name: "Stock Adjustment (Production/Consumption)",
    accountType: "Indirect Expense",
    required: false,
    purpose: "Profit-and-loss side of stock production and consumption.",
  },
  // Wave 11: stock movements outside the document flows, posted by
  // postInventoryMovementJournalTx under perpetual inventory.
  {
    code: "INVENTORY_ADJUSTMENT",
    name: "Inventory Adjustment Gain/Loss",
    accountType: "Indirect Expense",
    required: false,
    purpose:
      "Profit-and-loss side of stock count gains and losses, quick adjustments, silent movements and archives (perpetual inventory). A credit balance is a gain.",
  },
  {
    code: "INVENTORY_REVALUATION",
    name: "Inventory Revaluation",
    accountType: "Indirect Expense",
    required: false,
    purpose:
      "Profit-and-loss side of cost corrections and re-pricing of stock on hand (perpetual inventory). A credit balance is a gain.",
  },
  {
    code: ACCOUNTING_CONTROL_ACCOUNTS.FACTORY.baleSalesIncome,
    name: "Factory Bale Sales Income",
    accountType: "Income",
    required: false,
    purpose:
      "Factory bale sales: POS sales and invoices (wave 8.4). Older rows typed Revenue are reported, not changed.",
  },
  {
    code: "SALES-RETURNS",
    name: "Sales Returns & Allowances",
    accountType: "Income",
    required: false,
    purpose: "Contra-revenue for returns.",
  },
  {
    code: "FX-REVALUATION",
    name: "FX Revaluation Gain/Loss",
    accountType: "Indirect Expense",
    required: false,
    purpose: "Exchange differences (including legacy FX-agent settlements).",
  },
  {
    code: "FX-REALIZED",
    name: "Realized FX Gain/Loss",
    accountType: "Indirect Expense",
    required: false,
    purpose: "Historical settlement exchange gain (credit) or loss (debit) recognized on an invoice/payment match.",
  },
  {
    code: "FACTORY_CHARGES_PAYABLE",
    name: "Factory Charges Payable",
    accountType: "Liability",
    required: false,
    purpose: "Container charges owed by the factory.",
  },
  {
    code: "FACTORY_IMPORT_COST",
    name: "Factory Import Cost",
    accountType: "Direct Expense",
    required: false,
    purpose: "Raw material bought by the factory.",
  },
  {
    code: "FACTORY_FREIGHT_EXPENSE",
    name: "Freight Expense",
    accountType: "Direct Expense",
    required: false,
    purpose: "Freight on factory containers.",
  },
  {
    code: "FACTORY_OC_EXPENSE",
    name: "Other Charges Expense",
    accountType: "Direct Expense",
    required: false,
    purpose: "Other container charges.",
  },
  {
    code: "FREIGHT",
    name: "Freight",
    accountType: "Direct Expense",
    required: false,
    purpose: "Freight set at container creation.",
  },
  // Retail POS accounting defaults (wave 17 C): created when a Retail company's
  // accounting settings first need them; an existing account is never renamed,
  // retyped or restored, and a conflicting one refuses the Retail settings.
  ...(
    [
      ["RETAIL-CASH", "Retail Cash", "Cash", undefined, "Retail cash drawer."],
      ["RETAIL-CARD", "Retail Card Clearing", "Asset", undefined, "Retail card payments to be settled."],
      ["RETAIL-BANK", "Retail Bank Clearing", "Asset", undefined, "Retail bank-transfer payments to be settled."],
      ["RETAIL-MOBILE", "Retail Mobile Clearing", "Asset", undefined, "Retail mobile-money payments to be settled."],
      ["RETAIL-OTHER", "Retail Other Clearing", "Asset", undefined, "Retail payments by other methods."],
      ["RETAIL-SALES", "Retail Sales Revenue", "Income", "Direct Income", "Retail POS sales."],
      ["RETAIL-INVENTORY", "Retail Inventory Asset", "Asset", undefined, "Retail stock at cost."],
      [
        "RETAIL-PENDING-SACK",
        "Retail Pending Sack Inventory",
        "Asset",
        undefined,
        "Confirmed unopened supplier sacks awaiting item allocation.",
      ],
      [
        "RETAIL-IN-TRANSIT",
        "Retail Inventory In Transit",
        "Asset",
        undefined,
        "Retail stock dispatched between locations, awaiting confirmed receipt.",
      ],
      ["RETAIL-COGS", "Retail Cost of Goods Sold", "Direct Expense", undefined, "Cost of Retail POS sales."],
      ["RETAIL-DISCOUNTS", "Retail Discounts", "Expense", undefined, "Retail discounts given."],
      ["RETAIL-TAX", "Retail Tax Payable", "Liability", undefined, "Tax collected on Retail sales."],
      ["RETAIL-STORE-CREDIT", "Retail Store Credit", "Liability", undefined, "Store credit owed to Retail customers."],
      // Wave 17 (D): cash movement and shift-close journals, Retail stock journals.
      [
        "RETAIL-CASH-OVER-SHORT",
        "Retail Cash Over and Short",
        "Expense",
        undefined,
        "Counted less expected cash at a Retail shift close (short: debit; over: credit).",
      ],
      [
        "RETAIL-CASH-EXPENSE",
        "Retail Cash Expenses",
        "Expense",
        undefined,
        "Expenses paid out of a Retail cash drawer.",
      ],
      [
        "RETAIL-OWNER-FUNDS",
        "Retail Owner Cash Funding",
        "Equity",
        undefined,
        "Cash the owner puts into or takes out of a Retail drawer.",
      ],
      [
        "RETAIL-GRNI",
        "Retail Goods Received Not Invoiced",
        "Liability",
        undefined,
        "Retail stock received at cost, until the supplier invoice.",
      ],
      [
        "RETAIL-INVENTORY-ADJUSTMENT",
        "Retail Inventory Adjustments",
        "Expense",
        undefined,
        "Retail stock counted, written off, imported or re-costed.",
      ],
    ] as const
  ).map(([code, name, accountType, subType, purpose]) => ({
    code,
    name,
    accountType,
    ...(subType ? { subType } : {}),
    required: false,
    purpose,
  })),
];
