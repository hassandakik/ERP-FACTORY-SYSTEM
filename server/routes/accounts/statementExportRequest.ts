import { validateStatementDateRange } from "../../lib/accountStatementExportSafety";
import { eq, and } from "drizzle-orm";
import { db } from "../../db";
import { getPartyBalance } from "../../services/accounting/balances/ledgerBalanceEngine";
import { getCustomerByLedgerId } from "../../lib/factoryCustomerLedger";
import { bankAccounts, companies, employees, fixedAssets, ledgerAccounts } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { Request, Response } from "express";

function rawQuery(req: Request, res: Response) {
  const accountTypeRaw = req.query.accountType;
  const accountIdRaw = req.query.accountId;
  const startDateRaw = req.query.startDate;
  const endDateRaw = req.query.endDate;
  if (accountTypeRaw !== undefined && typeof accountTypeRaw !== "string") {
    return {
      done: true as const,
      value: res.status(400).json({ message: "accountType must be a single string value" }),
    };
  }
  if (typeof accountIdRaw !== "string") {
    return { done: true as const, value: res.status(400).json({ message: "Invalid accountId" }) };
  }
  if (startDateRaw !== undefined && typeof startDateRaw !== "string") {
    return {
      done: true as const,
      value: res.status(400).json({ message: "startDate must be a single YYYY-MM-DD value" }),
    };
  }
  if (endDateRaw !== undefined && typeof endDateRaw !== "string") {
    return {
      done: true as const,
      value: res.status(400).json({ message: "endDate must be a single YYYY-MM-DD value" }),
    };
  }

  return { done: false as const, accountTypeRaw, accountIdRaw, startDateRaw, endDateRaw };
}
export function exportRequest(req: Request, res: Response) {
  const query = rawQuery(req, res);
  if (query.done) return query;
  const { accountTypeRaw, accountIdRaw, startDateRaw, endDateRaw } = query;
  const accountType = accountTypeRaw || "ledger";
  const accountId = Number.parseInt(accountIdRaw, 10);
  if (!Number.isSafeInteger(accountId) || accountId <= 0) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid accountId" }) };
  }
  const startDate = startDateRaw;
  const endDate = endDateRaw;
  const dateRange = validateStatementDateRange(startDate, endDate);
  if (!dateRange.ok) return { done: true as const, value: res.status(400).json({ message: dateRange.message }) };

  return { done: false as const, accountType, accountId, startDate, endDate };
}
async function supplierName(companyId: number, accountId: number, res: Response) {
  const [acct] = await db
    .select({ name: companyScopedSuppliers.legalName, companyId: companyScopedSuppliers.companyId })
    .from(companyScopedSuppliers)
    .where(eq(companyScopedSuppliers.id, accountId));
  // A supplier of another company is exported only when this company posted to it.
  const postedHere =
    acct && acct.companyId && acct.companyId !== companyId
      ? (await getPartyBalance(db, { companyId, kind: "supplier", id: accountId })) !== null
      : true;
  if (!acct || !postedHere)
    return { done: true as const, value: res.status(404).json({ message: "Supplier not found" }) };
  const accountName = acct.name ?? "Supplier";

  return { done: false as const, accountName };
}
async function ledgerOwner(companyId: number, accountId: number, res: Response) {
  let ownedCustomerId: number | null = null;
  const [acct] = await db
    .select({ name: ledgerAccounts.name })
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, companyId)));
  if (!acct) return { done: true as const, value: res.status(404).json({ message: "Account not found" }) };
  const accountName = acct.name;
  // A ledger a customer owns exports that customer's ledger statement
  // (balance engine lines and the customer-owned opening).
  const owner = await getCustomerByLedgerId(accountId);
  if (owner && owner.companyId === companyId) ownedCustomerId = owner.id;

  return { done: false as const, accountName, ownedCustomerId };
}
export async function exportAccount(companyId: number, accountType: string, accountId: number, res: Response) {
  const accountName = "Account";
  const ownedCustomerId = null;
  const [company] = await db.select({ name: companies.name }).from(companies).where(eq(companies.id, companyId));

  // Wave 18 C: every master is read with the company check, and every
  // family opens at the balance engine's period opening (the on-screen
  // statement's pre-period balance): the master's opening with the
  // engine's side rule (sideless by account type) plus the lines the engine
  // attributes to it before startDate, in this company's vouchers, by
  // COALESCE(effective_date, voucher_date). Bank, fixed-asset and employee
  // exports carry that opening forward (they opened at zero).
  if (accountType === "ledger") {
    const ledger = await ledgerOwner(companyId, accountId, res);
    if (ledger.done) return ledger;
    return { ...ledger, company };
  }
  if (accountType === "bank") {
    return bankName(companyId, accountId, res).then((result) => ({ ...result, company, ownedCustomerId }));
  }
  if (accountType === "fixed-asset") {
    return assetName(companyId, accountId, res).then((result) => ({ ...result, company, ownedCustomerId }));
  }
  if (accountType === "supplier") {
    const supplier = await supplierName(companyId, accountId, res);
    if (supplier.done) return supplier;
    return { ...supplier, company, ownedCustomerId };
  }
  if (accountType === "employee") {
    return employeeName(companyId, accountId, res).then((result) => ({ ...result, company, ownedCustomerId }));
  }

  return { done: false as const, company, accountName, ownedCustomerId };
}
async function bankName(companyId: number, accountId: number, res: Response) {
  const [acct] = await db
    .select({ name: bankAccounts.name })
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, accountId), eq(bankAccounts.companyId, companyId)));
  if (!acct) return { done: true as const, value: res.status(404).json({ message: "Bank account not found" }) };
  const accountName = acct.name;
  return { done: false as const, accountName };
}
async function assetName(companyId: number, accountId: number, res: Response) {
  const [acct] = await db
    .select({ name: fixedAssets.name })
    .from(fixedAssets)
    .where(and(eq(fixedAssets.id, accountId), eq(fixedAssets.companyId, companyId)));
  if (!acct) return { done: true as const, value: res.status(404).json({ message: "Fixed asset not found" }) };
  const accountName = acct.name;
  return { done: false as const, accountName };
}
async function employeeName(companyId: number, accountId: number, res: Response) {
  const [acct] = await db
    .select({ firstName: employees.firstName, lastName: employees.lastName })
    .from(employees)
    .where(and(eq(employees.id, accountId), eq(employees.companyId, companyId)));
  if (!acct) return { done: true as const, value: res.status(404).json({ message: "Employee not found" }) };
  const accountName = `${acct.firstName} ${acct.lastName}`.trim();
  return { done: false as const, accountName };
}
