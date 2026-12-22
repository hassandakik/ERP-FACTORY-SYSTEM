// Extracted from ./purchase-orders.ts
import { findLedgerAccountByRoleName } from "../../services/accounting/ledgerRoleIdentity";
import { eq, and, isNull } from "drizzle-orm";
import { type DbTransaction } from "../../db";
import * as schema from "@shared/schema";
import type { InsertPurchaseOrder } from "@shared/schema";

export async function resolvePurchaseOrderPostingAccounts(tx: DbTransaction, po: InsertPurchaseOrder) {
  // Intercompany PO accounting is controlled only by the current company's
  // explicit companies.parent_company_id link. The legacy global
  // parentCompanyId setting must never turn an unrelated standalone company
  // into a subsidiary.
  const allCompanies = await tx.select().from(schema.companies);
  const currentCompany = allCompanies.find((c) => c.id === po.companyId);
  const explicitParentCompanyId = currentCompany?.parentCompanyId ?? null;
  const parentCompany = explicitParentCompanyId ? allCompanies.find((c) => c.id === explicitParentCompanyId) : null;

  let purchasesAccount = await tx
    .select()
    .from(schema.ledgerAccounts)
    .where(
      and(
        eq(schema.ledgerAccounts.companyId, po.companyId),
        eq(schema.ledgerAccounts.code, "PURCHASES"),
        isNull(schema.ledgerAccounts.deletedAt)
      )
    )
    .limit(1);

  if (!purchasesAccount.length) {
    const existing = await findLedgerAccountByRoleName(tx, po.companyId, "Purchases");
    if (existing) purchasesAccount = [existing];
  }
  if (!purchasesAccount.length) {
    const [newAccount] = await tx
      .insert(schema.ledgerAccounts)
      .values({
        companyId: po.companyId,
        code: "PURCHASES",
        name: "Purchases",
        accountType: "Expense",
        openingBalance: "0",
        openingBalanceSide: "Dr",
      })
      .returning();
    purchasesAccount = [newAccount];
  }
  return { currentCompany, parentCompany, purchasesAccount };
}
