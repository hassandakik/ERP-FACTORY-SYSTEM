// Extracted from ./groupConsolidationService.ts
import { moneyString } from "../../../lib/money";
import Decimal from "decimal.js";
import type { loadConsolidationMemberBalances } from "./loadConsolidationMemberBalances";
import { decimal } from "./loadConsolidationMemberBalances";

export interface ConsolidationElimination {
  pairCompanyIds: number[];
  debitCompanyId: number;
  debitAccountId: number;
  debitAccountKind?: "ledger" | "supplier";
  creditAccountKind?: "ledger" | "supplier";
  exactPairKey?: string;
  exactPairKind?: string;
  creditCompanyId: number;
  creditAccountId: number;
  amountUsd: string;
  narrative: string;
  kind: "intercompany_balance";
  posted: false;
}

export interface ConsolidationPair {
  companyIds: number[];
  companyNames: string[];
  exactPairKey?: string;
  exactPairKind?: string;
  status: string;
  receivables: string;
  payables: string;
  matchedUsd: string;
  differenceUsd: string;
  appliedUsd: string;
  reason: string | null;
}

export const absolute = (v: Decimal) => v.abs();
const accountKey = (companyId: number, id: number | null, kind?: string) =>
  kind === "supplier" ? `${companyId}:supplier:${id}` : `${companyId}:${id}`;

type MemberBalances = Awaited<ReturnType<typeof loadConsolidationMemberBalances>>;
type LinkedPair = MemberBalances["paired"]["pairs"][number];
type LinkedAccount = LinkedPair["accounts"][number];
type SignedAccount = LinkedAccount & { signed: Decimal };

function eliminationLine(
  pair: LinkedPair,
  credit: LinkedAccount,
  debit: LinkedAccount,
  amount: Decimal
): ConsolidationElimination {
  return {
    pairCompanyIds: pair.companyIds,
    ...(pair.exactPairKey
      ? {
          exactPairKey: pair.exactPairKey,
          exactPairKind: pair.exactPairKind,
          debitAccountKind: credit.accountKind ?? "ledger",
          creditAccountKind: debit.accountKind ?? "ledger",
        }
      : {}),
    debitCompanyId: credit.companyId,
    debitAccountId: credit.accountId,
    creditCompanyId: debit.companyId,
    creditAccountId: debit.accountId,
    amountUsd: moneyString(amount),
    narrative: `Consolidation-only: Dr intercompany payable ${credit.companyId}/${pair.exactPairKey ? (credit.accountKind ?? "ledger") + "/" : ""}${credit.accountId}, Cr intercompany receivable ${debit.companyId}/${pair.exactPairKey ? (debit.accountKind ?? "ledger") + "/" : ""}${debit.accountId}`,
    kind: "intercompany_balance",
    posted: false,
  };
}

function matchAcrossCompanies(
  pair: LinkedPair,
  entries: SignedAccount[],
  matched: Decimal,
  eliminations: ConsolidationElimination[]
) {
  let applied = decimal(0);
  let remaining = matched;
  const debtors = entries
    .filter((e) => e.signed.gt(0))
    .sort((a, b) => a.companyId - b.companyId || a.accountId - b.accountId);
  const creditors = entries
    .filter((e) => e.signed.lt(0))
    .sort((a, b) => a.companyId - b.companyId || a.accountId - b.accountId);
  const debitAvail = new Map(debtors.map((e) => [accountKey(e.companyId, e.accountId, e.accountKind), e.signed]));
  const creditAvail = new Map(
    creditors.map((e) => [accountKey(e.companyId, e.accountId, e.accountKind), e.signed.negated()])
  );
  for (const debit of debtors) {
    for (const credit of creditors) {
      if (remaining.lte(0)) break;
      if (debit.companyId === credit.companyId) continue;
      const debitKey = accountKey(debit.companyId, debit.accountId, debit.accountKind),
        creditKey = accountKey(credit.companyId, credit.accountId, credit.accountKind);
      const debitBalance = debitAvail.get(debitKey) ?? decimal(0);
      const creditBalance = creditAvail.get(creditKey) ?? decimal(0);
      const amount = Decimal.min(remaining, debitBalance, creditBalance);
      if (amount.lte(0)) continue;
      eliminations.push(eliminationLine(pair, credit, debit, amount));
      debitAvail.set(debitKey, debitBalance.minus(amount));
      creditAvail.set(creditKey, creditBalance.minus(amount));
      remaining = remaining.minus(amount);
      applied = applied.plus(amount);
    }
  }
  return { applied, remaining };
}

function applyRetainedEntries(rows: MemberBalances["rows"], retained: ConsolidationElimination[]) {
  const delta = new Map<string, Decimal>();
  for (const item of retained) {
    const debitKey = accountKey(item.debitCompanyId, item.debitAccountId, item.debitAccountKind);
    const creditKey = accountKey(item.creditCompanyId, item.creditAccountId, item.creditAccountKind);
    const n = decimal(item.amountUsd);
    delta.set(debitKey, (delta.get(debitKey) ?? decimal(0)).plus(n));
    delta.set(creditKey, (delta.get(creditKey) ?? decimal(0)).minus(n));
  }
  for (const r of rows) {
    const change =
      r.accountKind === "ledger" || r.accountKind === "supplier"
        ? (delta.get(accountKey(r.companyId, r.accountId, r.accountKind)) ?? decimal(0))
        : decimal(0);
    r.eliminationUsd = moneyString(change);
    r.adjustedUsd = moneyString(decimal(r.bookedUsd).plus(change));
  }
}

function retainCompletePairs(pairs: ConsolidationPair[], eliminations: ConsolidationElimination[]) {
  const blockedPairKeys = new Set(
    pairs.filter((p) => p.reason && decimal(p.matchedUsd).gt(0)).map((p) => p.exactPairKey ?? p.companyIds.join(":"))
  );
  const retained = eliminations.filter((e) => !blockedPairKeys.has(e.exactPairKey ?? e.pairCompanyIds.join(":")));
  return retained;
}

export function buildConsolidationEliminations({
  paired,
  balanceByKey,
  rows,
}: Pick<Awaited<ReturnType<typeof loadConsolidationMemberBalances>>, "paired" | "balanceByKey" | "rows">) {
  const eliminations: ConsolidationElimination[] = [];
  const pairs: ConsolidationPair[] = [];
  let blocked = 0;
  for (const pair of paired.pairs) {
    let reason: string | null = null,
      applied = decimal(0);
    const matched = decimal(pair.eliminated);
    if (pair.companyIds.length !== 2)
      reason = "Unpaired or multi-company account relationships cannot be safely journal-matched";
    else if (matched.lte(0))
      reason = pair.status === "matched" ? null : "No opposite-side receivable/payable amount to eliminate";
    else {
      // Never assume a negative and positive account in the SAME company are
      // counterparties, and never hide an unknown/misclassified account.
      const entries = pair.accounts.map((a) => {
        const row = balanceByKey.get(accountKey(a.companyId, a.accountId, a.accountKind));
        return { ...a, row, signed: decimal(row?.bookedUsd ?? a.balance) };
      });
      if (entries.some((a) => !a.row || a.row.financialClass === "unknown"))
        reason = pair.exactPairKey
          ? "Paired account is not a resolvable canonical financial row"
          : "Paired account is not a resolvable ledger financial row";
      else if (entries.some((a) => absolute(a.signed.minus(a.balance)).gt(pair.exactPairKey ? "0" : "0.01")))
        reason = "Group linked-account balance disagrees with the canonical trial balance";
      else if (
        pair.companyIds.some((id) => {
          const s = entries.filter((e) => e.companyId === id).map((e) => e.signed);
          return s.some((x) => x.gt(0)) && s.some((x) => x.lt(0));
        })
      )
        reason = "Mixed receivable and payable sides within one company require document-level attribution";
      else {
        const result = matchAcrossCompanies(pair, entries, matched, eliminations);
        applied = result.applied;
        const remaining = result.remaining;
        if (remaining.gt("0.01")) reason = "Cannot fully map paired elimination into distinct company ledger lines";
      }
    }
    if (reason && matched.gt(0)) applied = decimal(0); // Failed pair: do not claim a partial hypothetical journal
    pairs.push({
      companyIds: pair.companyIds,
      companyNames: pair.companyNames,
      ...(pair.exactPairKey ? { exactPairKey: pair.exactPairKey, exactPairKind: pair.exactPairKind } : {}),
      status: pair.status,
      receivables: moneyString(decimal(pair.receivables)),
      payables: moneyString(decimal(pair.payables)),
      matchedUsd: moneyString(matched),
      differenceUsd: moneyString(decimal(pair.difference)),
      appliedUsd: moneyString(applied),
      reason,
    });
    if (reason && matched.gt(0)) blocked++;
  }
  // Apply only balanced dual-leg presentation entries; source company books
  // stay exactly as posted. If a pair couldn't be fully mapped, discard all
  // of its hypothetical entries and report the gap explicitly.
  const retained = retainCompletePairs(pairs, eliminations);
  applyRetainedEntries(rows, retained);
  return { pairs, blocked, retained };
}
