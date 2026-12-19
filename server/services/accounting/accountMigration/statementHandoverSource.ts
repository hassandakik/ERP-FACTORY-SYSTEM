import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  accountStatementHandovers,
  companies,
  customers,
  ledgerAccounts,
  voucherEntries,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { getPartyBalance } from "../balances/ledgerBalanceEngine";
import { AccountMigrationConflict } from "./accountMigrationConflict";

import type { StatementHandoverInput } from "./statementHandoverPreview";
async function activeCompanies(tx: DbTransaction, { sourceCompanyId, destinationCompanyId }: StatementHandoverInput) {
  if (sourceCompanyId === destinationCompanyId)
    throw new AccountMigrationConflict("Choose two different companies.", 400);
  const companyRows = await tx
    .select()
    .from(companies)
    .where(inArray(companies.id, [sourceCompanyId, destinationCompanyId]));
  const source = companyRows.find((row) => row.id === sourceCompanyId);
  const destination = companyRows.find((row) => row.id === destinationCompanyId);
  if (!source || !destination || !source.active || !destination.active)
    throw new AccountMigrationConflict("Both companies must exist and be active.", 404);
  return { source, destination };
}
async function lockAccount(
  tx: DbTransaction,
  { accountId, sourceCompanyId }: StatementHandoverInput,
  source: typeof companies.$inferSelect
) {
  const [done] = await tx
    .select({ id: accountStatementHandovers.id })
    .from(accountStatementHandovers)
    .where(eq(accountStatementHandovers.originalAccountId, accountId));
  if (done)
    throw new AccountMigrationConflict(
      `Account #${accountId} was already handed over (receipt #${done.id}); it must not be moved again.`
    );
  const [account] = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, sourceCompanyId)))
    .for("update");
  if (!account) throw new AccountMigrationConflict(`Account #${accountId} is not in ${source.name}.`, 404);
  if (!account.active || account.deletedAt)
    throw new AccountMigrationConflict(`Account #${accountId} is inactive or deleted.`);
  if (account.subType === "account_migration_clearing" || account.accountType === "Intercompany")
    throw new AccountMigrationConflict("Clearing accounts cannot be handed over.");
  return account;
}
export async function handoverSource(tx: DbTransaction, input: StatementHandoverInput) {
  const { sourceCompanyId, accountId } = input;
  const { source, destination } = await activeCompanies(tx, input);
  const account = await lockAccount(tx, input, source);
  const linked = await tx
    .select()
    .from(customers)
    .where(
      and(
        eq(customers.companyId, sourceCompanyId),
        eq(customers.ledgerAccountId, accountId),
        isNull(customers.deletedAt)
      )
    )
    .for("update");
  if (linked.length > 1)
    throw new AccountMigrationConflict(`Account #${accountId} is linked to several customers; review ownership first.`);
  const customer = linked[0] ?? null;
  return { source, destination, account, customer };
}
export async function verifiedBalance(
  tx: DbTransaction,
  { sourceCompanyId, accountId }: StatementHandoverInput,
  customer: { id: number } | null,
  live: ReadonlyArray<{ entry: typeof voucherEntries.$inferSelect }>
) {
  const kind = customer ? ("customer" as const) : ("ledger" as const);
  const partyId = customer ? customer.id : accountId;
  const balance = await getPartyBalance(tx, { companyId: sourceCompanyId, kind, id: partyId });
  if (!balance || balance.openingSideAssumed)
    throw new AccountMigrationConflict("The opening balance side is not recorded; set it before the handover.");
  const lineTotal = live.reduce(
    (sum, hit) => sum.plus(toMoney(hit.entry.debitAmount ?? "0")).minus(toMoney(hit.entry.creditAmount ?? "0")),
    toMoney(balance.masterOpening)
  );
  if (!lineTotal.eq(toMoney(balance.closing)) || !toMoney(balance.closing).eq(toMoney(balance.historicalBaseClosing))) {
    throw new AccountMigrationConflict(
      `Account #${accountId} statement does not reconcile to its ledger balance; review it first.`
    );
  }
  return { balance, kind, partyId };
}
