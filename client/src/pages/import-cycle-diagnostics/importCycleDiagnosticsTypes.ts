import { importCycleDiagnosticsText } from "@/i18n/catalog/import-cycle-diagnostics";
// Extracted from ./ImportCycleDiagnostics.tsx: response types and display metadata.
export interface ImportCycleData {
  netImportCycleBalance: number;
  components: {
    supplierBalance: number;
    stockOtwValue: number;
    dutyAgentBalance: number;
    transporterAgentBalance: number;
    loansBalance: number;
    cashBalance: number;
    bankBalance: number;
    assetBalance: number;
    directExpenseBalance: number;
    indirectExpenseBalance: number;
    generalExpenseBalance: number;
    governmentTaxesBalance: number;
    incomeBalance: number;
    liabilityBalance: number;
    profitBalance: number;
    equityTransactionBalance: number;
    apTransactionBalance: number;
    stockOnFloorValue: number;
    cogsBalance: number;
    consumptionBalance: number;
    productionBalance: number;
    payrollExpenseBalance: number;
    salaryAdvancesBalance: number;
    payrollLiabilitiesBalance: number;
    openingBalanceEquity: number;
    openingStockValue: number;
  };
}

export interface DiagnosticIssue {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  description: string;
  impact: number;
  howToFix: string;
  category: string;
}

export interface BucketVariance {
  bucket: string;
  computed: number;
  fromAccounts: number;
  variance: number;
  accountsInBucket: number;
}

export interface UncategorizedAccount {
  accountId: number;
  accountName: string;
  accountCode: string;
  parentType: string;
  bucket: string;
  balance: number;
}

export interface ComponentAudit {
  key: string;
  label: string;
  value: number;
  source: "ledger" | "inventory" | "containers" | "sales" | "employees" | "calculated";
  ledgerVerified: boolean;
  ledgerSum?: number;
  variance?: number;
}

export interface Reconciliation {
  buckets: BucketVariance[];
  uncategorizedAccounts: UncategorizedAccount[];
  totalUncategorized: number;
  significantVarianceCount: number;
  componentAudit?: ComponentAudit[];
}

export interface ContainerAuditEntry {
  containerId: number;
  containerNumber: string;
  status: string;
  supplierName: string;
  itemsTotal: number;
  chargesTotal: number;
  grandTotal: number;
  voucherDebits: number;
  voucherCredits: number;
  difference: number;
  voucherCount: number;
  hasDiscrepancy: boolean;
}

export interface DiagnosticsData {
  issues: DiagnosticIssue[];
  summary: {
    totalIssues: number;
    criticalCount: number;
    warningCount: number;
    totalImpact: number;
  };
  reconciliation?: Reconciliation;
  containerAudit?: ContainerAuditEntry[];
}

export interface ComponentInfo {
  key: string;
  label: string;
  category: "asset" | "expense" | "liability";
  inFormula: boolean;
  sign: "+" | "-";
}

export const componentConfig: ComponentInfo[] = [
  {
    key: "stockOtwValue",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.stockOtwInTransit");
    },
    category: "asset",
    inFormula: true,
    sign: "+",
  },
  {
    key: "cashBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.cash");
    },
    category: "asset",
    inFormula: true,
    sign: "+",
  },
  {
    key: "bankBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.bank");
    },
    category: "asset",
    inFormula: true,
    sign: "+",
  },
  {
    key: "stockOnFloorValue",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.stockOnFloor");
    },
    category: "asset",
    inFormula: true,
    sign: "+",
  },
  {
    key: "assetBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.otherAssets");
    },
    category: "asset",
    inFormula: true,
    sign: "+",
  },
  {
    key: "salaryAdvancesBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.salaryAdvances");
    },
    category: "asset",
    inFormula: true,
    sign: "+",
  },
  {
    key: "indirectExpenseBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.indirectExpenses");
    },
    category: "expense",
    inFormula: true,
    sign: "+",
  },
  {
    key: "payrollExpenseBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.payrollExpenses");
    },
    category: "expense",
    inFormula: true,
    sign: "+",
  },
  {
    key: "governmentTaxesBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.governmentTaxes");
    },
    category: "expense",
    inFormula: true,
    sign: "+",
  },
  {
    key: "cogsBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.costOfGoodsSold");
    },
    category: "expense",
    inFormula: true,
    sign: "+",
  },
  {
    key: "supplierBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.supplierPayables");
    },
    category: "liability",
    inFormula: true,
    sign: "-",
  },
  {
    key: "dutyAgentBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.dutyAgent");
    },
    category: "liability",
    inFormula: true,
    sign: "-",
  },
  {
    key: "transporterAgentBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.transporterAgent");
    },
    category: "liability",
    inFormula: true,
    sign: "-",
  },
  {
    key: "loansBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.loans");
    },
    category: "liability",
    inFormula: true,
    sign: "-",
  },
  {
    key: "liabilityBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.otherLiabilities");
    },
    category: "liability",
    inFormula: true,
    sign: "-",
  },
  {
    key: "profitBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.profitRetainedEarnings");
    },
    category: "liability",
    inFormula: true,
    sign: "-",
  },
  {
    key: "equityTransactionBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.equityTransfers");
    },
    category: "liability",
    inFormula: true,
    sign: "-",
  },
  {
    key: "apTransactionBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.accountsPayable");
    },
    category: "liability",
    inFormula: true,
    sign: "-",
  },
  {
    key: "incomeBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.income");
    },
    category: "liability",
    inFormula: true,
    sign: "-",
  },
  {
    key: "payrollLiabilitiesBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.payrollLiabilities");
    },
    category: "liability",
    inFormula: true,
    sign: "-",
  },
  {
    key: "openingBalanceEquity",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.openingBalanceEquity");
    },
    category: "liability",
    inFormula: true,
    sign: "+",
  },
  {
    key: "directExpenseBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.importChargesCapitalised");
    },
    category: "expense",
    inFormula: false,
    sign: "+",
  },
  {
    key: "generalExpenseBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.generalExpensesPurchases");
    },
    category: "expense",
    inFormula: false,
    sign: "+",
  },
  {
    key: "consumptionBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.consumptionInInventory");
    },
    category: "expense",
    inFormula: false,
    sign: "+",
  },
  {
    key: "productionBalance",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.productionInInventory");
    },
    category: "expense",
    inFormula: false,
    sign: "+",
  },
  {
    key: "openingStockValue",
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.openingStockValue");
    },
    category: "asset",
    inFormula: false,
    sign: "+",
  },
];

export const CATEGORY_META = {
  asset: {
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.assets");
    },
    colorClass: "text-success-soft-foreground",
    bgClass: "bg-success-soft",
    borderClass: "border-success-soft-border",
  },
  expense: {
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.expenses");
    },
    colorClass: "text-warning-soft-foreground",
    bgClass: "bg-warning-soft",
    borderClass: "border-warning-soft-border",
  },
  liability: {
    get label() {
      return importCycleDiagnosticsText("import-cycle-diagnostics.liabilities");
    },
    colorClass: "text-destructive-soft-foreground",
    bgClass: "bg-destructive-soft",
    borderClass: "border-destructive-soft-border",
  },
};
