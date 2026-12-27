import { db } from "../../db";
import { companyStockValue } from "../../services/inventory/stock-valuation/stockValuation";
import { storage } from "../../storage";
import { isParentCompanyContext } from "../helpers/supplierBalanceHelpers";
import {
  bankAccounts,
  containers,
  employees,
  ledgerAccounts,
  salesItems,
  stockItems,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { MoneyDecimal, debitMinusCredit, sumMoney, toMoney } from "../../lib/money";
import type { ImportCycleBalanceSnapshot } from "../../services/debug/importCycleDiagnosticTypes";
import {
  drOpening,
  getAccountTypeBalance,
  getTransactionOnlyBalance,
} from "../../services/debug/importCycleDiagnosticFoundationHelpers";
import { collectImportCycleInventoryIssues } from "../../services/debug/collectImportCycleInventoryIssues";

export async function collectImportCycleBalanceSnapshot(companyId: number): Promise<ImportCycleBalanceSnapshot> {
  const { issues } = await collectImportCycleInventoryIssues(companyId);

  const supplierEntries = await db
    .select({
      creditAmount: voucherEntries.creditAmount,
      debitAmount: voucherEntries.debitAmount,
    })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
    .where(
      and(
        isNotNull(voucherEntries.supplierId),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false)
      )
    );

  const isParentContext = await isParentCompanyContext(companyId);
  let supplierOpeningTotal = new MoneyDecimal(0);
  if (isParentContext) {
    const allSuppliers = await storage.getAllSuppliers();
    const supplierIdsWithActivity = new Set(
      (
        await db
          .select({ supplierId: voucherEntries.supplierId })
          .from(voucherEntries)
          .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
          .where(
            and(
              isNotNull(voucherEntries.supplierId),
              eq(vouchers.companyId, companyId),
              isNull(vouchers.deletedAt),
              eq(vouchers.optional, false)
            )
          )
      )
        .map((entry) => entry.supplierId)
        .filter(Boolean)
    );

    const companyContainers = await db
      .select({ supplierId: containers.supplierId })
      .from(containers)
      .where(eq(containers.companyId, companyId));
    for (const container of companyContainers) {
      if (container.supplierId) supplierIdsWithActivity.add(container.supplierId);
    }

    supplierOpeningTotal = sumMoney(
      allSuppliers
        .filter((supplier) => supplierIdsWithActivity.has(supplier.id))
        .map((supplier) => supplier.openingBalance)
    );
  }

  const supplierBalance = supplierOpeningTotal.minus(debitMinusCredit(supplierEntries));

  const otwContainers = await db
    .select()
    .from(containers)
    .where(and(eq(containers.companyId, companyId), eq(containers.status, "OTW")));
  const stockOtwValue = sumMoney(otwContainers.map((container) => container.grandTotal));

  const cashBalance = await getAccountTypeBalance(companyId, "Cash", false);
  const ledgerBankBalance = await getAccountTypeBalance(companyId, "Bank", false);
  const standaloneBankEntries = await db
    .select({
      bankAccountId: voucherEntries.bankAccountId,
      creditAmount: voucherEntries.creditAmount,
      debitAmount: voucherEntries.debitAmount,
    })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
    .innerJoin(bankAccounts, eq(voucherEntries.bankAccountId, bankAccounts.id))
    .where(
      and(
        isNotNull(voucherEntries.bankAccountId),
        isNull(voucherEntries.ledgerAccountId),
        isNull(bankAccounts.linkedLedgerId),
        eq(bankAccounts.companyId, companyId),
        isNull(bankAccounts.deletedAt),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false)
      )
    );
  const standaloneBankAccounts = await db
    .select()
    .from(bankAccounts)
    .where(
      and(eq(bankAccounts.companyId, companyId), isNull(bankAccounts.deletedAt), isNull(bankAccounts.linkedLedgerId))
    );
  const standaloneBankOpening = sumMoney(
    standaloneBankAccounts.map((account) => drOpening(account.openingBalance, account.openingBalanceSide))
  );
  const standaloneBankVoucher = debitMinusCredit(standaloneBankEntries);

  const bankBalance = ledgerBankBalance.plus(standaloneBankOpening).plus(standaloneBankVoucher);
  const assetBalance = await getAccountTypeBalance(companyId, "Asset", false);
  const dutyAgentBalance = await getAccountTypeBalance(companyId, "Duty Agent", true);
  const transporterAgentBalance = await getAccountTypeBalance(companyId, "Transporter Agent", true);
  const loansBalance = await getAccountTypeBalance(companyId, "Loans", true);
  const liabilityBalance = await getAccountTypeBalance(companyId, "Liability", true);
  const profitBalance = await getAccountTypeBalance(companyId, "Profit", true);
  const incomeBalance = await getAccountTypeBalance(companyId, "Income", true);
  const indirectExpenseBalance = await getAccountTypeBalance(companyId, "Indirect Expense", false);
  const governmentTaxesBalance = await getAccountTypeBalance(companyId, "Government Taxes", false);
  const payrollExpenseBalance = await getAccountTypeBalance(companyId, "Payroll Expense", false);
  const salaryAdvancesBalance = await getAccountTypeBalance(companyId, "Salary Advances", false);
  const generalExpenseBalance = await getAccountTypeBalance(companyId, "Expense", false);
  const equityTransactionBalance = await getTransactionOnlyBalance(companyId, "Equity", true);
  const apTransactionBalance = await getTransactionOnlyBalance(companyId, "Accounts Payable", true);

  // Wave 11: the one stock valuation (stockValuation.ts, SUM(total_value)).
  const stockOnFloorValue = toMoney(await companyStockValue(db, companyId));

  const cogsData = await db
    .select({ totalCost: salesItems.totalCost })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false)));
  const cogsBalance = sumMoney(cogsData.map((item) => item.totalCost));

  const employeesData = await db
    .select({ currentBalance: employees.currentBalance })
    .from(employees)
    .where(and(eq(employees.companyId, companyId), isNull(employees.deletedAt)));
  const payrollLiabilitiesBalance = sumMoney(
    employeesData.map((employee) => toMoney(employee.currentBalance)).filter((balance) => balance.greaterThan(0))
  );

  const allAccountsForOpening = await db
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), isNull(ledgerAccounts.deletedAt)));
  // Dr openings minus Cr openings is the sum of debit-signed openings, so the equity is its negation.
  const openingBalanceEquityBeforeStock = sumMoney(
    allAccountsForOpening.map((account) => drOpening(account.openingBalance, account.openingBalanceSide))
  ).negated();

  const stockItemsWithOpening = await db
    .select({ openingValue: stockItems.openingValue })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)));
  const openingStockValue = sumMoney(stockItemsWithOpening.map((item) => item.openingValue));
  const openingBalanceEquity = openingBalanceEquityBeforeStock.minus(openingStockValue);

  const assets = sumMoney([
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
  ]);
  const liabilities = sumMoney([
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
  ]).minus(openingBalanceEquity);
  // Math.round's rule (halves toward +infinity), applied to the exact value.
  const netImportCycleBalance = assets.minus(liabilities).toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_CEIL).toNumber();

  return {
    issues,
    stockOtwValue: stockOtwValue.toNumber(),
    cashBalance: cashBalance.toNumber(),
    bankBalance: bankBalance.toNumber(),
    stockOnFloorValue: stockOnFloorValue.toNumber(),
    assetBalance: assetBalance.toNumber(),
    salaryAdvancesBalance: salaryAdvancesBalance.toNumber(),
    indirectExpenseBalance: indirectExpenseBalance.toNumber(),
    payrollExpenseBalance: payrollExpenseBalance.toNumber(),
    governmentTaxesBalance: governmentTaxesBalance.toNumber(),
    cogsBalance: cogsBalance.toNumber(),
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
    openingBalanceEquity: openingBalanceEquity.toNumber(),
    openingStockValue: openingStockValue.toNumber(),
    generalExpenseBalance: generalExpenseBalance.toNumber(),
    netImportCycleBalance,
  };
}
