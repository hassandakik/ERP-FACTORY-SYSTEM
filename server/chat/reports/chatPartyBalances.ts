/**
 * Balances for the chat reports, read from the one balance engine so the
 * assistant answers with the figures the statements and trial balance show.
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { bankAccounts, customers, ledgerAccounts, voucherEntries, vouchers } from "@shared/schema";
import { db } from "../../db";
import { toMoney } from "../../lib/money";
import { accountTypeNamesOf } from "../../services/accounting/account/accountClassification";
import {
  getPartyBalances,
  getPartyBalancesByKind,
  liveVouchersOf,
  type PartyBalance,
  type PartyBalanceKind,
  VOUCHER_BOOKED_ON,
} from "../../services/accounting/balances/ledgerBalanceEngine";

const CASH_AND_BANK = ["cash", "bank"];
/** Ledger types that never hold what a party owes or is owed. */
const NOT_A_PARTY = new Set([...CASH_AND_BANK, ...accountTypeNamesOf("income", "expense", "equity")]);

const typeOf = (party: PartyBalance) => (party.accountType ?? "").trim().toLowerCase();

/** Everything posted for these kinds, without deleted records or ledger accounts that are switched off. */
async function currentBalances(companyId: number, kinds: readonly PartyBalanceKind[]): Promise<PartyBalance[]> {
  const requests = kinds.map((kind) => ({ kind, memo: false }));
  const [{ results }, active] = await Promise.all([
    getPartyBalancesByKind(db, { companyId }, requests),
    db
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.active, true))),
  ]);
  const activeLedgers = new Set(active.map((account) => account.id));
  return kinds
    .flatMap((kind) => results.get(kind)?.parties ?? [])
    .filter((party) => !party.deleted && (party.kind !== "ledger" || activeLedgers.has(party.id ?? 0)));
}

/** Cash and bank ledger accounts, and the bank accounts, by type and name. */
export async function loadCashAndBankBalances(companyId: number): Promise<PartyBalance[]> {
  const parties = await currentBalances(companyId, ["ledger", "bank"]);
  return parties
    .filter((party) => party.kind === "bank" || CASH_AND_BANK.includes(typeOf(party)))
    .sort((a, b) => (a.accountType ?? "").localeCompare(b.accountType ?? "") || a.name.localeCompare(b.name));
}

/** Bank accounts by name; each balance includes its linked ledger account, as bank reconciliation does. */
export async function loadBankAccountBalances(companyId: number) {
  const [{ results }, banks] = await Promise.all([
    getPartyBalancesByKind(db, { companyId }, [
      { kind: "bank", memo: false },
      { kind: "ledger", memo: false },
    ]),
    db
      .select()
      .from(bankAccounts)
      .where(and(eq(bankAccounts.companyId, companyId), isNull(bankAccounts.deletedAt)))
      .orderBy(bankAccounts.name),
  ]);
  const closing = (kind: "bank" | "ledger", id: number | null) =>
    id === null ? "0" : results.get(kind)?.parties.find((party) => party.id === id)?.closing;
  return banks.map((bank) => ({
    code: bank.code,
    name: bank.name,
    bankName: bank.bankName,
    accountNumber: bank.accountNumber,
    balance: toMoney(closing("bank", bank.id)).plus(toMoney(closing("ledger", bank.linkedLedgerId))),
  }));
}

/**
 * Current balance of each ledger account. An account linked to a customer has
 * none of its own: its lines are the customer's, so it answers with theirs.
 */
export async function loadLedgerAccountBalances(
  companyId: number,
  ids: readonly number[]
): Promise<Map<number, number>> {
  const [ledgers, linked] = await Promise.all([
    getPartyBalances(db, { companyId, kind: "ledger", ids }),
    db
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.companyId, companyId), inArray(customers.ledgerAccountId, [...ids]))),
  ]);
  const customerIds = linked.map((customer) => customer.id);
  const owners = await getPartyBalances(db, { companyId, kind: "customer", ids: customerIds });
  const balances = new Map<number, number>();
  for (const party of ledgers.parties) if (party.id) balances.set(party.id, toMoney(party.closing).toNumber());
  for (const party of owners.parties) {
    if (party.linkedLedgerAccountId) balances.set(party.linkedLedgerAccountId, toMoney(party.closing).toNumber());
  }
  return balances;
}

/**
 * Customers, suppliers and other balance-sheet accounts, largest first, that
 * owe the company (`owesUs`) or that it owes, by more than `minimum`.
 */
export async function loadOutstandingParties(
  companyId: number,
  query: { owesUs: boolean; minimum: number; limit: number }
): Promise<Array<{ party: PartyBalance; amount: number }>> {
  const parties = await currentBalances(companyId, ["ledger", "customer", "supplier", "factorySupplier"]);
  return parties
    .filter((party) => party.kind !== "ledger" || !NOT_A_PARTY.has(typeOf(party)))
    .map((party) => ({
      party,
      amount: toMoney(party.closing)
        .times(query.owesUs ? 1 : -1)
        .toNumber(),
    }))
    .filter(({ amount }) => amount > query.minimum)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, query.limit);
}

const DATED_COLUMN = {
  ledger: voucherEntries.ledgerAccountId,
  customer: voucherEntries.customerId,
  supplier: voucherEntries.supplierId,
  factorySupplier: voucherEntries.factorySupplierId,
} as const;

type DatedKind = keyof typeof DATED_COLUMN;
const isDatedKind = (kind: string): kind is DatedKind => kind in DATED_COLUMN;

/** Last posted date of each party, by `kind:id`; a customer's linked ledger account counts as the customer. */
export async function loadLastPostedDates(
  companyId: number,
  parties: readonly PartyBalance[]
): Promise<Map<string, string>> {
  const owners = new Map<string, string>();
  for (const party of parties) {
    owners.set(`${party.kind}:${party.id}`, `${party.kind}:${party.id}`);
    if (party.linkedLedgerAccountId) owners.set(`ledger:${party.linkedLedgerAccountId}`, `${party.kind}:${party.id}`);
  }
  const idsByKind = new Map<DatedKind, number[]>();
  for (const key of owners.keys()) {
    const [kind, id] = key.split(":");
    if (isDatedKind(kind)) idsByKind.set(kind, [...(idsByKind.get(kind) ?? []), Number(id)]);
  }
  const last = new Map<string, string>();
  await Promise.all(
    [...idsByKind].map(async ([kind, ids]) => {
      const column = DATED_COLUMN[kind];
      const rows = await db
        .select({ id: column, lastDate: sql<string>`MAX(${VOUCHER_BOOKED_ON})::text` })
        .from(voucherEntries)
        .innerJoin(sql`${vouchers} v`, sql`v.id = ${voucherEntries.voucherId}`)
        .where(and(liveVouchersOf(companyId, null), inArray(column, ids)))
        .groupBy(column);
      for (const row of rows) {
        const owner = owners.get(`${kind}:${row.id}`);
        if (owner && row.lastDate > (last.get(owner) ?? "")) last.set(owner, row.lastDate);
      }
    })
  );
  return last;
}
