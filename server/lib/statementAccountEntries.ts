import { db } from "../db";
import { storage } from "../storage";
import { ledgerAccounts, bankAccounts, fixedAssets, customers, employees } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { eq, and } from "drizzle-orm";
import { getPartyBalance } from "../services/accounting/balances/ledgerBalanceEngine";
import { StatementAccountNotFoundError, customerStatementEntries } from "./accountStatementPdfGeneratorHelpers";
import type { StatementPdfOptions } from "./accountStatementPdfGenerator";
async function ledgerStatement(
  { accountType, accountId, companyId, startDate, endDate }: StatementPdfOptions,
  customerOwnerId: number | null
) {
  const [acct] = await db
    .select({ name: ledgerAccounts.name })
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, companyId)));
  if (!acct) throw new StatementAccountNotFoundError(accountType, accountId);
  const accountName = acct.name ?? "Ledger Account";
  const rawEntries = customerOwnerId
    ? await customerStatementEntries(companyId, customerOwnerId, startDate, endDate)
    : await storage.getVoucherEntriesByLedger(accountId, startDate, endDate, companyId);
  return { accountName, rawEntries };
}
async function bankStatement({ accountType, accountId, companyId, startDate, endDate }: StatementPdfOptions) {
  const [acct] = await db
    .select({ name: bankAccounts.name })
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, accountId), eq(bankAccounts.companyId, companyId)));
  if (!acct) throw new StatementAccountNotFoundError(accountType, accountId);
  const accountName = acct.name ?? "Bank Account";
  const rawEntries = await storage.getVoucherEntriesByBankAccount(accountId, startDate, endDate, companyId, {
    ownedOnly: true,
  });
  return { accountName, rawEntries };
}
async function assetStatement({ accountType, accountId, companyId, startDate, endDate }: StatementPdfOptions) {
  const [acct] = await db
    .select({ name: fixedAssets.name })
    .from(fixedAssets)
    .where(and(eq(fixedAssets.id, accountId), eq(fixedAssets.companyId, companyId)));
  if (!acct) throw new StatementAccountNotFoundError(accountType, accountId);
  const accountName = acct.name ?? "Fixed Asset";
  const rawEntries = await storage.getVoucherEntriesByFixedAsset(accountId, startDate, endDate, companyId, {
    ownedOnly: true,
  });
  return { accountName, rawEntries };
}
async function supplierStatement({ accountType, accountId, companyId, startDate, endDate }: StatementPdfOptions) {
  const [acct] = await db
    .select({ legalName: companyScopedSuppliers.legalName, companyId: companyScopedSuppliers.companyId })
    .from(companyScopedSuppliers)
    .where(eq(companyScopedSuppliers.id, accountId));
  // A supplier of another company is shown only when this company posted to it.
  const postedHere =
    acct && acct.companyId && acct.companyId !== companyId
      ? (await getPartyBalance(db, { companyId, kind: "supplier", id: accountId })) !== null
      : true;
  if (!acct || !postedHere) throw new StatementAccountNotFoundError(accountType, accountId);
  const accountName = acct.legalName ?? "Supplier";
  const rawEntries = await storage.getVoucherEntriesBySupplier(accountId, companyId, startDate, endDate, {
    ownedOnly: true,
  });
  return { accountName, rawEntries };
}
async function employeeStatement({ accountType, accountId, companyId, startDate, endDate }: StatementPdfOptions) {
  const [acct] = await db
    .select({ firstName: employees.firstName, lastName: employees.lastName })
    .from(employees)
    .where(and(eq(employees.id, accountId), eq(employees.companyId, companyId)));
  if (!acct) throw new StatementAccountNotFoundError(accountType, accountId);
  const accountName = `${acct.firstName} ${acct.lastName}`;
  const rawEntries = await storage.getVoucherEntriesByEmployee(accountId, companyId, startDate, endDate, {
    ownedOnly: true,
  });
  return { accountName, rawEntries };
}
async function customerStatement({ accountType, accountId, companyId, startDate, endDate }: StatementPdfOptions) {
  const [acct] = await db
    .select({ legalName: customers.legalName })
    .from(customers)
    .where(and(eq(customers.id, accountId), eq(customers.companyId, companyId)));
  if (!acct) throw new StatementAccountNotFoundError(accountType, accountId);
  const accountName = acct.legalName ?? "Customer";
  const rawEntries = await customerStatementEntries(companyId, accountId, startDate, endDate);
  return { accountName, rawEntries };
}
export async function statementAccountEntries(opts: StatementPdfOptions, customerOwnerId: number | null) {
  const { accountType } = opts;
  if (accountType === "ledger") {
    return ledgerStatement(opts, customerOwnerId);
  }
  if (accountType === "bank") {
    return bankStatement(opts);
  }
  if (accountType === "fixed-asset") {
    return assetStatement(opts);
  }
  if (accountType === "supplier") {
    return supplierStatement(opts);
  }
  if (accountType === "employee") {
    return employeeStatement(opts);
  }
  if (accountType === "customer") {
    return customerStatement(opts);
  }
  throw new Error(`Unknown account type: ${accountType}`);
}
