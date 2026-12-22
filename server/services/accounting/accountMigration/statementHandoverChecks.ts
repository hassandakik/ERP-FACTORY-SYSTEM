

import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { getPartyBalance } from "../balances/ledgerBalanceEngine";
import { AccountMigrationConflict } from "./accountMigrationConflict";
import { currencyTotals } from "./statementHandoverPlan";
import { previewStatementHandoverTx } from "./statementHandoverPreview";
import { withOpeningLine } from "./statementHandoverOpeningLine";
import { defined } from "@shared/defined";
import {
  liveLines,
} from "./statementHandoverAccounts";

type Preview = Awaited<ReturnType<typeof previewStatementHandoverTx>>["data"];
type Party = Awaited<ReturnType<typeof getPartyBalance>>;
function checkClearing(d: Preview, clearingSource: Party, clearingDestination: Party) {
  const closing = toMoney(d.balance.closing);
  if (
    !toMoney(clearingSource?.closing ?? "0")
      .minus(toMoney(d.clearing.sourceBalance))
      .eq(closing) ||
    !toMoney(clearingDestination?.closing ?? "0")
      .minus(toMoney(d.clearing.destinationBalance))
      .eq(closing.negated())
  ) {
    throw new AccountMigrationConflict("The clearing pair did not move by equal and opposite amounts.");
  }
}
type Transfer = {
  src: number;
  dest: number;
  accountId: number;
  successor: { id: number };
  successorCustomerId: number | null;
};
async function closingBalances(
  tx: DbTransaction,
  d: Preview,
  { src, dest, accountId, successor, successorCustomerId }: Transfer
) {
  const kind = d.customer ? ("customer" as const) : ("ledger" as const);
  const [after, moved, clearingSource, clearingDestination] = await Promise.all([
    getPartyBalance(tx, { companyId: src, kind, id: d.customer ? d.customer.id : accountId }),
    getPartyBalance(tx, {
      companyId: dest,
      kind,
      id: d.customer ? defined(successorCustomerId, "successor customer id") : successor.id,
    }),
    getPartyBalance(tx, { companyId: src, kind: "ledger", id: d.clearing.sourceAccountId }),
    getPartyBalance(tx, { companyId: dest, kind: "ledger", id: d.clearing.destinationAccountId }),
  ]);
  const closing = toMoney(d.balance.closing);
  if (!after || !toMoney(after.closing).isZero())
    throw new AccountMigrationConflict(`The original account did not close to zero (${after?.closing ?? "missing"}).`);
  if (!moved || !toMoney(moved.closing).eq(closing))
    throw new AccountMigrationConflict(
      `The successor balance ${moved?.closing ?? "missing"} differs from the original ${d.balance.closing}.`
    );
  checkClearing(d, clearingSource, clearingDestination);
  return { after, moved, clearingSource, clearingDestination };
}
export async function verifyHandover(tx: DbTransaction, d: Preview, transfer: Transfer, opening: boolean) {
  const { src, dest, accountId, successor, successorCustomerId } = transfer;
  const balances = await closingBalances(tx, d, transfer);
  const successorCurrencies = currencyTotals(await liveLines(tx, dest, successor.id, successorCustomerId));
  const expected = withOpeningLine(d.perCurrency, opening ? d.balance.masterOpening : null);
  if (JSON.stringify(successorCurrencies) !== JSON.stringify(expected)) {
    throw new AccountMigrationConflict("Per-currency totals of the successor differ from the original statement.");
  }
  const originalCurrencies = currencyTotals(await liveLines(tx, src, accountId, d.customer?.id ?? null));
  const openingAdd = (currency: string) => (currency === "USD" ? toMoney(d.balance.masterOpening) : toMoney(0));
  if (
    Object.entries(originalCurrencies).some(
      ([currency, row]) =>
        !toMoney(row.native).plus(openingAdd(currency)).isZero() ||
        !toMoney(row.base).plus(openingAdd(currency)).isZero()
    )
  ) {
    throw new AccountMigrationConflict("The original account does not net to zero in every currency.");
  }
  return { ...balances, originalCurrencies, successorCurrencies };
}
