import { and, eq } from "drizzle-orm";
import {
  bankAccounts, customers, employees, fixedAssets, ledgerAccounts,
  factoryAccountWhatsappRules, partyAccountWhatsappRules,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { WhatsAppStatementAccountType } from "@shared/whatsappStatementAccountType";
import { db } from "../db";

export type AccountWhatsappRuleSettings = Pick<typeof factoryAccountWhatsappRules.$inferSelect,
  "enabled" | "whatsappChatId" | "sendOnPayment" | "sendOnReceipt" | "sendOnJournal">;

export async function findAccountWhatsappRule(companyId: number, accountId: number, accountType: WhatsAppStatementAccountType = "ledger") {
  if (accountType === "ledger") {
    const [rule] = await db.select().from(factoryAccountWhatsappRules).where(and(
      eq(factoryAccountWhatsappRules.companyId, companyId),
      eq(factoryAccountWhatsappRules.ledgerAccountId, accountId),
    ));
    return rule;
  }
  const [rule] = await db.select().from(partyAccountWhatsappRules).where(and(
    eq(partyAccountWhatsappRules.companyId, companyId),
    eq(partyAccountWhatsappRules.accountType, accountType),
    eq(partyAccountWhatsappRules.accountId, accountId),
  ));
  return rule;
}

export async function upsertAccountWhatsappRule(companyId: number, accountId: number, accountType: WhatsAppStatementAccountType, settings: AccountWhatsappRuleSettings) {
  const values = { ...settings, updatedAt: new Date() };
  if (accountType === "ledger") {
    const [rule] = await db.insert(factoryAccountWhatsappRules)
      .values({ companyId, ledgerAccountId: accountId, ...values })
      .onConflictDoUpdate({ target: [factoryAccountWhatsappRules.companyId, factoryAccountWhatsappRules.ledgerAccountId], set: values })
      .returning();
    return rule;
  }
  const [rule] = await db.insert(partyAccountWhatsappRules)
    .values({ companyId, accountType, accountId, ...values })
    .onConflictDoUpdate({ target: [partyAccountWhatsappRules.companyId, partyAccountWhatsappRules.accountType, partyAccountWhatsappRules.accountId], set: values })
    .returning();
  return rule;
}

// A send and a rule write must prove ownership in the selected company.
// Shared/cross-company parties are intentionally not eligible for linking.
export async function resolveWhatsappStatementAccount(companyId: number, accountId: number, accountType: WhatsAppStatementAccountType): Promise<{ name: string } | undefined> {
  if (accountType === "ledger") {
    const [row] = await db.select({ name: ledgerAccounts.name }).from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.id, accountId)));
    return row && { name: row.name ?? "Ledger Account" };
  }
  if (accountType === "employee") {
    const [row] = await db.select({ firstName: employees.firstName, lastName: employees.lastName }).from(employees)
      .where(and(eq(employees.companyId, companyId), eq(employees.id, accountId)));
    return row && { name: [row.firstName, row.lastName].filter(Boolean).join(" ") || "Employee" };
  }
  if (accountType === "bank") {
    const [row] = await db.select({ name: bankAccounts.name }).from(bankAccounts)
      .where(and(eq(bankAccounts.companyId, companyId), eq(bankAccounts.id, accountId)));
    return row && { name: row.name ?? "Bank Account" };
  }
  if (accountType === "customer") {
    const [row] = await db.select({ name: customers.legalName }).from(customers)
      .where(and(eq(customers.companyId, companyId), eq(customers.id, accountId)));
    return row && { name: row.name ?? "Customer" };
  }
  if (accountType === "supplier") {
    const [row] = await db.select({ name: companyScopedSuppliers.legalName }).from(companyScopedSuppliers)
      .where(and(eq(companyScopedSuppliers.companyId, companyId), eq(companyScopedSuppliers.id, accountId)));
    return row && { name: row.name ?? "Supplier" };
  }
  const [row] = await db.select({ name: fixedAssets.name }).from(fixedAssets)
    .where(and(eq(fixedAssets.companyId, companyId), eq(fixedAssets.id, accountId)));
  return row && { name: row.name ?? "Fixed Asset" };
}
