import { and, eq, isNull } from "drizzle-orm";
import { customers, ledgerAccounts } from "@shared/schema";
import type { DbTransaction } from "../../db";

type Account = typeof ledgerAccounts.$inferSelect;
async function account(tx: DbTransaction, companyId: number, condition: ReturnType<typeof eq>, types: string[], purpose: string) {
  const rows = await tx.select().from(ledgerAccounts).where(and(
    eq(ledgerAccounts.companyId, companyId), condition,
    eq(ledgerAccounts.active, true), isNull(ledgerAccounts.deletedAt),
  )).limit(2).for("update");
  if (rows.length !== 1 || !types.includes(rows[0].accountType))
    throw new Error("Missing or ambiguous active destination " + purpose + " account");
  return rows[0];
}

export async function linkedContainerSaleAccountsTx(tx: DbTransaction, input: {
  companyId: number; customerId: number; commissionAccountId?: number | null;
  hasCommission: boolean; inventoryAccountId: number; git: boolean;
}) {
  const { companyId, customerId } = input;
  const [customer] = await tx.select().from(customers).where(and(
    eq(customers.companyId, companyId), eq(customers.id, customerId),
    eq(customers.active, true), isNull(customers.deletedAt),
  )).for("update");
  if (!customer?.ledgerAccountId) throw new Error("Choose an active destination customer with a linked receivable account");
  const receivable = await account(tx, companyId, eq(ledgerAccounts.id, customer.ledgerAccountId), ["Asset", "Current Asset"], "customer receivable");
  const revenue = await account(tx, companyId, eq(ledgerAccounts.code, "SALES_REV"), ["Income"], "sales revenue");
  const commission = input.hasCommission ? await account(tx, companyId,
    input.commissionAccountId ? eq(ledgerAccounts.id, input.commissionAccountId) : eq(ledgerAccounts.code, "COMMISSION_REVENUE"),
    ["Income"], "commission revenue") : null;
  let inventory: Account | null = null, cogs: Account | null = null;
  if (input.git) {
    inventory = await account(tx, companyId, eq(ledgerAccounts.id, input.inventoryAccountId), ["Asset", "Current Asset"], "inventory");
    if (inventory.code !== "INVENTORY") throw new Error("Original receipt inventory account changed");
    cogs = await account(tx, companyId, eq(ledgerAccounts.code, "COGS"), ["Expense", "Direct Expense", "Cost of Goods Sold"], "COGS");
  }
  return {
    customerLedgerId: receivable.id, salesAccountId: revenue.id,
    commissionAccountId: commission?.id ?? null, inventoryAccountId: inventory?.id ?? null,
    cogsAccountId: cogs?.id ?? null,
  };
}
