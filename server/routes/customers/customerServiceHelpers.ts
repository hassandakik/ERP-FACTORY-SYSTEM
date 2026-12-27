// Extracted from ./customerService.ts
import { and, eq, sql } from "drizzle-orm";
import { customers, insertCustomerSchema, ledgerAccounts, type Customer } from "@shared/schema";
import { type DbTransaction } from "../../db";
import { logAudit } from "../helpers/_helpers";
import { CustomerRouteError } from "../../services/customers/customerErrors";
import type { CustomerAuditActor } from "../../services/customers/customerInput";

async function nextCustomerCode(tx: DbTransaction, companyId: number): Promise<string> {
  // Live and replay creation allocate codes from the same company sequence.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('phase9-customer-create'), ${companyId})`);
  const [maxRow] = await tx
    .select({
      maxSuffix: sql<string>`MAX(CAST(NULLIF(REGEXP_REPLACE(code, '[^0-9]', '', 'g'), '') AS integer))`,
    })
    .from(customers)
    .where(and(eq(customers.companyId, companyId), sql`code LIKE 'CUST%'`));

  let suffix = maxRow?.maxSuffix ? Number.parseInt(maxRow.maxSuffix, 10) + 1 : 1;
  let code = `CUST${suffix.toString().padStart(3, "0")}`;
  // Historical ledgers may remain after their original customer was removed.
  // Reserve their codes so new customers never inherit old ledger activity.
  while (
    (
      await tx
        .select({ id: ledgerAccounts.id })
        .from(ledgerAccounts)
        .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, `CUST-${code}`)))
        .limit(1)
    ).length
  ) {
    suffix += 1;
    code = `CUST${suffix.toString().padStart(3, "0")}`;
  }
  return code;
}

/**
 * A new customer, its own receivable ledger account and the audit row, on the
 * caller's transaction: the one way the live route (POST /api/customers) and
 * the replay of a customer created offline on a PC
 * (server/edge/customerCreateApply.ts) create a customer.
 */
export async function createCustomerTx(
  tx: DbTransaction,
  companyId: number,
  input: unknown,
  actor: CustomerAuditActor
): Promise<Customer> {
  const parsed = insertCustomerSchema.parse({
    ...(input && typeof input === "object" ? input : {}),
    companyId,
  });
  if (parsed.ledgerAccountId !== undefined) {
    const [linkedLedger] = await tx
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.id, parsed.ledgerAccountId), eq(ledgerAccounts.companyId, companyId)))
      .limit(1);
    if (!linkedLedger) {
      throw new CustomerRouteError(400, "Linked ledger account must belong to the customer company");
    }
  }
  const code = await nextCustomerCode(tx, companyId);
  const ledgerCode = `CUST-${code}`;
  const { role: _role, ...auditActor } = actor;
  // Wave 16 (B): the customer, its ledger account and the audit row are
  // written in one transaction (the audit was best-effort after the insert).
  const [created] = await tx
    .insert(customers)
    .values({ ...parsed, code })
    .returning();
  await logAudit(
    {
      ...auditActor,
      companyId,
      action: "create",
      tableName: "customers",
      recordId: created.id,
      recordIdentifier: created.legalName,
      changes: {
        name: { old: null, new: created.legalName },
        code: { old: null, new: created.code },
        phone: { old: null, new: created.phone || null },
        openingBalance: { old: null, new: created.openingBalance || "0" },
        openingBalanceSide: { old: null, new: created.openingBalanceSide || null },
      },
    },
    tx
  );

  const [ledgerAccount] = await tx
    .insert(ledgerAccounts)
    .values({
      companyId,
      code: ledgerCode,
      name: `${created.legalName} - Customer Account`,
      accountType: "Asset",
      subType: "Accounts Receivable",
      // The customer record owns the opening (owner rule 1): the balance
      // engine counts customers.opening_balance once and ignores the linked
      // ledger's own opening, so the new ledger starts at zero instead of a
      // copy that every ledger-only reader used to add a second time.
      openingBalance: "0",
      openingBalanceSide: "Dr",
      active: true,
    })
    .returning();
  const [linked] = await tx
    .update(customers)
    .set({ ledgerAccountId: ledgerAccount.id })
    .where(eq(customers.id, created.id))
    .returning();
  return linked;
}
