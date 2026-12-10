import type Decimal from "decimal.js";
import { signedOpeningBalance, toMoney, type MoneyInput } from "../../lib/money";
import type { AccountLike } from "../../netPositionHelperModel";
import { defaultOpeningSide } from "../accounting/account/accountClassification";
import type { FxAgentWalletSnapshot } from "./fxAgentWalletDb";

type WalletLedgerAccount = Pick<
  AccountLike,
  "id" | "accountType" | "subType" | "openingBalance" | "openingBalanceSide"
>;

interface WalletLedgerLine {
  ledgerAccountId: number | null;
  debitAmount: MoneyInput;
  creditAmount: MoneyInput;
  baseDebitAmount?: MoneyInput;
  baseCreditAmount?: MoneyInput;
}

export interface FxWalletReportLedgerBasis {
  postedUsd: Decimal;
  preciseUsd: Decimal;
  roundingOnly: boolean;
}

function openingWalletLedgerBases(accounts: readonly WalletLedgerAccount[], walletAccountIds: ReadonlySet<number>) {
  const bases = new Map<number, FxWalletReportLedgerBasis>();
  for (const account of accounts) {
    if (!walletAccountIds.has(account.id)) continue;
    const side =
      account.openingBalanceSide === "Dr" || account.openingBalanceSide === "Cr"
        ? account.openingBalanceSide
        : defaultOpeningSide(account.accountType, account.subType);
    const opening = signedOpeningBalance(account.openingBalance, side);
    bases.set(account.id, { postedUsd: opening, preciseUsd: opening, roundingOnly: true });
  }
  return bases;
}

interface WalletLedgerTotal {
  ledgerAccountId: number | null;
  debit: MoneyInput;
  credit: MoneyInput;
  preciseNet: MoneyInput;
  roundingOnly: boolean;
}

/** Apply the report's PostgreSQL aggregates, with per-line rounding evidence already computed. */
export function buildFxWalletReportBasesFromTotals(
  accounts: readonly WalletLedgerAccount[],
  walletAccountIds: ReadonlySet<number>,
  totals: readonly WalletLedgerTotal[]
) {
  const bases = openingWalletLedgerBases(accounts, walletAccountIds);
  for (const row of totals) {
    if (row.ledgerAccountId === null) continue;
    const basis = bases.get(row.ledgerAccountId);
    if (!basis) continue;
    basis.postedUsd = basis.postedUsd.plus(toMoney(row.debit)).minus(toMoney(row.credit));
    basis.preciseUsd = basis.preciseUsd.plus(toMoney(row.preciseNet));
    basis.roundingOnly = row.roundingOnly;
  }
  return bases;
}

/**
 * Keep two bases for wallet accounts only: the actual posted cents used by
 * Net Position and the historical base amounts used by the wallet/ledger
 * reconciliation. Use the same visible lines as the report, including its
 * cutoff and held-charge exclusions; never widen the reconciliation tolerance.
 */
export function buildFxWalletReportLedgerBases<T extends WalletLedgerLine>(
  accounts: readonly WalletLedgerAccount[],
  walletAccountIds: ReadonlySet<number>,
  entries: Iterable<T>,
  includeLine: (entry: T) => boolean
): Map<number, FxWalletReportLedgerBasis> {
  const bases = openingWalletLedgerBases(accounts, walletAccountIds);
  if (bases.size === 0) return bases;

  for (const entry of entries) {
    if (entry.ledgerAccountId === null) continue;
    const basis = bases.get(entry.ledgerAccountId);
    if (!basis || !includeLine(entry)) continue;
    const debit = toMoney(entry.debitAmount);
    const credit = toMoney(entry.creditAmount);
    const baseDebit = toMoney(entry.baseDebitAmount ?? entry.debitAmount);
    const baseCredit = toMoney(entry.baseCreditAmount ?? entry.creditAmount);
    basis.postedUsd = basis.postedUsd.plus(debit).minus(credit);
    basis.preciseUsd = basis.preciseUsd.plus(baseDebit).minus(baseCredit);
    basis.roundingOnly =
      basis.roundingOnly && baseDebit.toDecimalPlaces(2).eq(debit) && baseCredit.toDecimalPlaces(2).eq(credit);
  }
  return bases;
}

/**
 * A wallet may differ from the posted cent total by more than one cent after
 * repeated settlements, even though every individual line is correctly rounded.
 * Accept that case only when the precise book and independent wallet snapshot
 * agree within the existing cent tolerance and each line proves ordinary rounding.
 * The report adjustment remains current value minus the displayed posted basis.
 */
export function reconcileFxWalletReport(
  basis: FxWalletReportLedgerBasis,
  snapshot: Pick<FxAgentWalletSnapshot, "synchronized" | "state" | "currentUsd" | "postedRevaluationUsd">
): { matching: boolean; change: Decimal | null } {
  const revaluation = toMoney(snapshot.postedRevaluationUsd);
  const preciseMatches = basis.preciseUsd.minus(revaluation).minus(snapshot.state.totalBookUsd).abs().lte("0.01");
  const postedMatches = basis.postedUsd.minus(revaluation).minus(snapshot.state.totalBookUsd).abs().lte("0.01");
  const matching = snapshot.synchronized && preciseMatches && (postedMatches || basis.roundingOnly);
  const change = matching && snapshot.currentUsd !== null ? toMoney(snapshot.currentUsd).minus(basis.postedUsd) : null;
  return { matching, change };
}
