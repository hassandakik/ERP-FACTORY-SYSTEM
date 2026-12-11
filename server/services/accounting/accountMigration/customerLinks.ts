import { and, eq, inArray, isNull } from "drizzle-orm";
import { customers, ledgerAccounts, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { getPartyBalance, getPartyBalances } from "../balances/ledgerBalanceEngine";
import { AccountMigrationConflict } from "./accountMigrationConflict";

export type MigrationCustomerLink = { customerId: number; accountId: number };

/**
 * A linked customer owns the ledger's balance in the canonical engine.
 * Temporary ledger migration is safe only when that owner has no opening
 * balance or separate customer-targeted voucher history of its own.
 * The customer remains in its company; only its ledger is moved.
 */
export async function loadMigrationAccountBalances(
  tx: DbTransaction,
  companyId: number,
  accountIds: number[],
  lock = false
) {
  const accountQuery = tx
    .select({ id: ledgerAccounts.id, openingBalance: ledgerAccounts.openingBalance })
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), inArray(ledgerAccounts.id, accountIds)));
  const accounts = await (lock ? accountQuery.for("update") : accountQuery);
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const customerQuery = tx
    .select()
    .from(customers)
    .where(and(eq(customers.companyId, companyId), inArray(customers.ledgerAccountId, accountIds)));
  const linked = await (lock ? customerQuery.for("update") : customerQuery);
  const ledger = await getPartyBalances(tx, { companyId, kind: "ledger", ids: accountIds });
  const balances = new Map(ledger.parties.map((party) => [party.id, party]));
  const customerLinks: MigrationCustomerLink[] = [];
  for (const accountId of accountIds) {
    const account = byId.get(accountId);
    if (!account) throw new AccountMigrationConflict(`Account ${accountId} is no longer in the source company.`, 404);
    const owners = linked.filter((customer) => customer.ledgerAccountId === accountId);
    if (owners.length === 0 && balances.has(accountId)) continue;
    const customer = owners[0];
    if (
      owners.length !== 1 ||
      !customer ||
      customer.deletedAt ||
      !toMoney(customer.openingBalance).isZero() ||
      !toMoney(account.openingBalance).isZero()
    ) {
      throw new AccountMigrationConflict(
        `Account ${accountId} has a customer opening balance or ambiguous ownership; it needs reconciliation before migration.`
      );
    }
    const [directEntry] = await tx
      .select({ id: voucherEntries.id })
      .from(voucherEntries)
      .where(eq(voucherEntries.customerId, customer.id))
      .limit(1);
    if (directEntry) {
      throw new AccountMigrationConflict(
        `Customer ${customer.legalName} has separate customer voucher history. Move the customer through a dedicated customer migration instead.`
      );
    }
    const balance = await getPartyBalance(tx, { companyId, kind: "customer", id: customer.id });
    if (!balance || balance.linkedLedgerAccountId !== accountId) {
      throw new AccountMigrationConflict(`Customer ownership for account ${accountId} could not be verified.`);
    }
    balances.set(accountId, balance);
    customerLinks.push({ customerId: customer.id, accountId });
  }
  return { balances, customerLinks };
}

export async function detachMigrationCustomerLinks(
  tx: DbTransaction,
  companyId: number,
  links: readonly MigrationCustomerLink[]
): Promise<void> {
  for (const link of links) {
    const [changed] = await tx
      .update(customers)
      .set({ ledgerAccountId: null })
      .where(
        and(
          eq(customers.companyId, companyId),
          eq(customers.id, link.customerId),
          eq(customers.ledgerAccountId, link.accountId)
        )
      )
      .returning({ id: customers.id });
    if (!changed) throw new AccountMigrationConflict(`Customer ${link.customerId} changed before migration.`);
  }
}

export async function snapshotMigrationCustomerLedgerClosings(
  tx: DbTransaction,
  companyId: number,
  links: readonly MigrationCustomerLink[]
): Promise<Map<number, string>> {
  const closings = new Map<number, string>();
  for (const link of links) {
    const balance = await getPartyBalance(tx, { companyId, kind: "ledger", id: link.accountId });
    if (!balance || !toMoney(balance.masterOpening).isZero()) {
      throw new AccountMigrationConflict(
        `Migrated customer ledger ${link.accountId} is missing or its opening balance changed.`
      );
    }
    closings.set(link.accountId, balance.closing);
  }
  return closings;
}

/**
 * Restore only the original link after the ledger and its vouchers return.
 * Any replacement link is a conflict, not something we overwrite. Existing
 * direct customer activity can remain: verify its balance plus the returned
 * ledger's balance is exactly the canonical customer balance after relinking.
 */
export async function restoreMigrationCustomerLinks(
  tx: DbTransaction,
  companyId: number,
  links: readonly MigrationCustomerLink[],
  expectedClosings?: ReadonlyMap<number, string>
): Promise<void> {
  for (const link of links) {
    const [customer] = await tx
      .select()
      .from(customers)
      .where(and(eq(customers.companyId, companyId), eq(customers.id, link.customerId)))
      .for("update");
    if (!customer || customer.deletedAt || customer.ledgerAccountId !== null) {
      throw new AccountMigrationConflict(
        `Customer ${link.customerId} changed or has a replacement ledger; the return was rolled back.`
      );
    }
    const [ledgerAccount] = await tx
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.id, link.accountId)))
      .for("update");
    if (!ledgerAccount) throw new AccountMigrationConflict(`Returned ledger ${link.accountId} is missing.`);
    const [customerBefore, ledgerBefore] = await Promise.all([
      getPartyBalance(tx, { companyId, kind: "customer", id: link.customerId }),
      getPartyBalance(tx, { companyId, kind: "ledger", id: link.accountId }),
    ]);
    const expectedLedger = expectedClosings?.get(link.accountId);
    if (
      !customerBefore ||
      !ledgerBefore ||
      !toMoney(ledgerBefore.masterOpening).isZero() ||
      (expectedClosings && (expectedLedger === undefined || !toMoney(ledgerBefore.closing).eq(toMoney(expectedLedger))))
    ) {
      throw new AccountMigrationConflict(`Returned ledger ${link.accountId} failed its closing-balance check.`);
    }
    const expected = toMoney(customerBefore.closing).plus(toMoney(ledgerBefore.closing));
    const [changed] = await tx
      .update(customers)
      .set({ ledgerAccountId: link.accountId })
      .where(
        and(eq(customers.id, link.customerId), eq(customers.companyId, companyId), isNull(customers.ledgerAccountId))
      )
      .returning({ id: customers.id });
    const actual = await getPartyBalance(tx, { companyId, kind: "customer", id: link.customerId });
    if (
      !changed ||
      !actual ||
      actual.linkedLedgerAccountId !== link.accountId ||
      !expected.eq(toMoney(actual.closing))
    ) {
      throw new AccountMigrationConflict(`Customer ${link.customerId} balance changed when restoring its ledger link.`);
    }
  }
}
