// Extracted from ./importCycleDiagnosticAnalysis.ts to keep that module under the source-size cap.
import { db } from "../../db";
import { round2 } from "../../netPositionHelper";
import { ledgerAccounts } from "@shared/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { AccountContribution, BucketVariance, ImportCycleBalanceSnapshot } from "./importCycleDiagnosticTypes";
import { toMoney } from "../../lib/money";

export async function computeImportCycleAccountBalances(companyId: number, snapshot: ImportCycleBalanceSnapshot) {
  const {
    issues,
    stockOtwValue,
    cashBalance,
    bankBalance,
    stockOnFloorValue,
    assetBalance,
    salaryAdvancesBalance,
    indirectExpenseBalance,
    payrollExpenseBalance,
    governmentTaxesBalance,
    cogsBalance,
    supplierBalance,
    dutyAgentBalance,
    transporterAgentBalance,
    loansBalance,
    liabilityBalance,
    profitBalance,
    equityTransactionBalance,
    apTransactionBalance,
    incomeBalance,
    payrollLiabilitiesBalance,
    openingBalanceEquity,
    openingStockValue,
    netImportCycleBalance,
  } = snapshot;

  const accountContributions: AccountContribution[] = [];
  const allAccountsForRecon = await db
    .select({
      id: ledgerAccounts.id,
      name: ledgerAccounts.name,
      code: ledgerAccounts.code,
      parentType: sql<string>`${ledgerAccounts.accountType}`.as("parentType"),
      currentBalance: sql<string>`COALESCE(${ledgerAccounts.openingBalance}, '0')`.as("currentBalance"),
      currentBalanceSide: sql<string>`COALESCE(${ledgerAccounts.openingBalanceSide}, 'Dr')`.as("currentBalanceSide"),
    })
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), isNull(ledgerAccounts.deletedAt)));

  const reconBuckets: Record<string, number> = {
    supplierBalance: 0,
    dutyAgentBalance: 0,
    transporterAgentBalance: 0,
    loansBalance: 0,
    liabilityBalance: 0,
    profitBalance: 0,
    incomeBalance: 0,
    assetBalance: 0,
    indirectExpenseBalance: 0,
    governmentTaxesBalance: 0,
    salaryAdvancesBalance: 0,
    payrollExpenseBalance: 0,
    cashBalance: 0,
    bankBalance: 0,
    uncategorized: 0,
  };

  for (const account of allAccountsForRecon) {
    const balanceRaw = toMoney(account.currentBalance).toNumber();
    if (Math.abs(balanceRaw) < 0.01) continue;

    const parentType = account.parentType || "UNKNOWN";
    const name = account.name?.toUpperCase() || "";
    const side = account.currentBalanceSide || "Dr";
    const [bucket, normalSide] = reconciliationBucket(parentType, name);
    const signedBalance = !normalSide || side === normalSide ? balanceRaw : -balanceRaw;

    reconBuckets[bucket] = round2((reconBuckets[bucket] || 0) + signedBalance);
    accountContributions.push({
      accountId: account.id,
      accountName: account.name || "Unknown",
      accountCode: account.code || "",
      parentType,
      bucket,
      balance: round2(signedBalance),
    });
  }

  const variances: BucketVariance[] = [
    ["supplierBalance", supplierBalance],
    ["dutyAgentBalance", dutyAgentBalance],
    ["transporterAgentBalance", transporterAgentBalance],
    ["loansBalance", loansBalance],
    ["liabilityBalance", liabilityBalance],
    ["profitBalance", profitBalance],
    ["incomeBalance", incomeBalance],
    ["assetBalance", assetBalance],
    ["indirectExpenseBalance", indirectExpenseBalance],
    ["governmentTaxesBalance", governmentTaxesBalance],
    ["salaryAdvancesBalance", salaryAdvancesBalance],
    ["payrollExpenseBalance", payrollExpenseBalance],
    ["cashBalance", cashBalance],
    ["bankBalance", bankBalance],
  ].map(([bucket, computed]) => ({
    bucket: bucket as string,
    computed: round2(computed as number),
    fromAccounts: reconBuckets[bucket as string],
    variance: 0,
    accountsInBucket: 0,
  }));

  for (const variance of variances) {
    variance.variance = round2(variance.computed - variance.fromAccounts);
    variance.accountsInBucket = accountContributions.filter((account) => account.bucket === variance.bucket).length;
  }

  const significantVariances = variances.filter((variance) => Math.abs(variance.variance) > 1);
  const uncategorizedAccounts = accountContributions.filter(
    (account) => account.bucket === "uncategorized" && Math.abs(account.balance) > 1
  );

  if (uncategorizedAccounts.length > 0) {
    const totalUncategorized = uncategorizedAccounts.reduce((sum, account) => sum + account.balance, 0);
    issues.push({
      id: "uncategorized-accounts",
      type: "uncategorized-accounts",
      details: { accounts: uncategorizedAccounts },
      severity: "warning",
      title: "Accounts with Unknown Category",
      description: `Found ${uncategorizedAccounts.length} account(s) with balance of $${Math.abs(totalUncategorized).toFixed(2)} that don't fit any standard category. These may be causing the imbalance.`,
      impact: Math.abs(totalUncategorized),
      howToFix:
        "Review these accounts and ensure they have the correct parent type set: " +
        uncategorizedAccounts.map((account) => account.accountName).join(", "),
      category: "Account Mapping",
    });
  }

  for (const variance of significantVariances) {
    issues.push({
      id: `variance-${variance.bucket}`,
      type: "variance",
      details: {
        bucket: variance.bucket,
        computed: variance.computed,
        fromAccounts: variance.fromAccounts,
      },
      severity: "warning",
      title: `Variance in ${variance.bucket}`,
      description: `Computed value ($${variance.computed.toFixed(2)}) differs from account-level sum ($${variance.fromAccounts.toFixed(2)}) by $${Math.abs(variance.variance).toFixed(2)}. This may indicate double-counting or a calculation discrepancy.`,
      impact: Math.abs(variance.variance),
      howToFix:
        "Check if any accounts are being counted in multiple buckets, or if there's a special calculation that's not reflected in the account balances.",
      category: "Reconciliation",
    });
  }
  return {
    apTransactionBalance,
    assetBalance,
    bankBalance,
    cashBalance,
    cogsBalance,
    dutyAgentBalance,
    equityTransactionBalance,
    governmentTaxesBalance,
    incomeBalance,
    indirectExpenseBalance,
    issues,
    liabilityBalance,
    loansBalance,
    netImportCycleBalance,
    openingBalanceEquity,
    openingStockValue,
    payrollExpenseBalance,
    payrollLiabilitiesBalance,
    profitBalance,
    reconBuckets,
    salaryAdvancesBalance,
    significantVariances,
    stockOnFloorValue,
    stockOtwValue,
    supplierBalance,
    transporterAgentBalance,
    uncategorizedAccounts,
    variances,
  };
}

const reconciliationRules = new Map<string, readonly [string, "Cr" | "Dr"]>([
  ["SUPPLIER", ["supplierBalance", "Cr"]],
  ["DUTY_AGENT", ["dutyAgentBalance", "Cr"]],
  ["TRANSPORTER_AGENT", ["transporterAgentBalance", "Cr"]],
  ["LOAN", ["loansBalance", "Cr"]],
  ["LIABILITY", ["liabilityBalance", "Cr"]],
  ["PROFIT", ["profitBalance", "Cr"]],
  ["INCOME", ["incomeBalance", "Cr"]],
  ["SALES", ["incomeBalance", "Cr"]],
  ["ASSET", ["assetBalance", "Dr"]],
  ["INDIRECT_EXPENSE", ["indirectExpenseBalance", "Dr"]],
  ["OPERATING_EXPENSE", ["indirectExpenseBalance", "Dr"]],
  ["GOVERNMENT_TAXES", ["governmentTaxesBalance", "Dr"]],
  ["SALARY_ADVANCE", ["salaryAdvancesBalance", "Dr"]],
  ["CASH", ["cashBalance", "Dr"]],
  ["BANK", ["bankBalance", "Dr"]],
]);

function reconciliationBucket(parentType: string, name: string) {
  const rule = reconciliationRules.get(parentType);
  if (rule) return rule;
  if (parentType.includes("EXPENSE") && /SALARY|PAYROLL|WAGE/.test(name)) {
    return ["payrollExpenseBalance", "Dr"] as const;
  }
  return ["uncategorized", null] as const;
}
