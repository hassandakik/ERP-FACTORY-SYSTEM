import type { DbTransaction } from "../../../db";
import type { Decimal } from "decimal.js";
import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { getPartyBalance } from "../../accounting/balances/ledgerBalanceEngine";
import { toMoney } from "../../../lib/money";
import { logAudit } from "../../helpers/auditWriteAdapter";

interface RebaselineFxAgentWalletInput {
  walletId: number;
  cid: number;
  today: string;
  expectedOpeningUsd: string;
  expectedLedgerBookUsd: string;
  reason: string;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

async function refuseWalletWithHistory(
  tx: DbTransaction,
  { cid, walletId, today }: { cid: number; walletId: number; today: string }
) {
  const movements = await tx.execute(sql`
            SELECT 1 FROM factory_fx_agent_wallet_operations
            WHERE company_id = ${cid} AND wallet_id = ${walletId} LIMIT 1
          `);
  if (movements.rows.length) {
    throw new Error("Wallet already has FX transactions; manual reconciliation is required");
  }
  const foreign = await tx.execute(sql`
            SELECT 1 FROM voucher_entries ve
            JOIN vouchers v ON v.id = ve.voucher_id
            JOIN factory_fx_agent_wallets w ON w.id = ${walletId} AND w.company_id = ${cid}
            WHERE v.company_id = ${cid} AND ve.ledger_account_id = w.ledger_account_id
              AND v.deleted_at IS NULL AND v.optional = false
              AND COALESCE(v.effective_date, v.voucher_date) <= ${today}::date
              AND ve.transaction_currency IS NOT NULL
              AND UPPER(ve.transaction_currency) <> 'USD'
            LIMIT 1
          `);
  if (foreign.rows.length) {
    throw new Error("Non-USD voucher history exists; review the account manually");
  }
}

async function requireChangedBalance(
  tx: DbTransaction,
  {
    previous,
    expectedOpeningUsd,
    current,
    expectedLedgerBookUsd,
  }: { previous: Decimal; expectedOpeningUsd: string; current: Decimal; expectedLedgerBookUsd: string }
) {
  if (!previous.eq(expectedOpeningUsd) || !current.eq(expectedLedgerBookUsd)) {
    throw new Error("Account or wallet balance changed. Reload before confirming the adjustment");
  }
  if (current.lte(0)) throw new Error("USD ledger balance must be positive to restart the wallet");
  if (current.minus(previous).abs().lte("0.01")) {
    throw new Error("FX wallet already matches the USD ledger");
  }
}

export function rebaselineFxAgentWallet({
  walletId,
  cid,
  today,
  expectedOpeningUsd,
  expectedLedgerBookUsd,
  reason,
  sessionUserId,
  sessionUsername,
}: RebaselineFxAgentWalletInput) {
  return db.transaction(async (tx) => {
    // Lock the wallet and its source ledger so two rebaseline requests
    // cannot race; the expected figures protect against a stale screen.
    const found = await tx.execute(sql`
            SELECT w.id, w.opening_usd::text AS "openingUsd",
              w.activated_on::text AS "activatedOn", a.name AS "accountName",
              a.account_type AS "accountType", a.opening_balance_currency AS "openingCurrency"
            FROM factory_fx_agent_wallets w
            JOIN ledger_accounts a ON a.id = w.ledger_account_id
            WHERE w.id = ${walletId} AND w.company_id = ${cid}
              AND a.company_id = ${cid} AND a.active = true AND a.deleted_at IS NULL
            FOR UPDATE OF w, a
          `);
    if (!found.rows.length) throw new Error("FX wallet or active ledger account not found");
    const account = found.rows[0];
    if (String(account.openingCurrency || "USD").toUpperCase() !== "USD") {
      throw new Error("Account opening currency is not USD; manual reconciliation required");
    }
    await refuseWalletWithHistory(tx, { cid, walletId, today });
    const accountIdRow = await tx.execute(sql`
            SELECT ledger_account_id AS id FROM factory_fx_agent_wallets
            WHERE id = ${walletId} AND company_id = ${cid}
          `);
    const accountId = Number(accountIdRow.rows[0].id);
    const ledger = await getPartyBalance(tx, { kind: "ledger", companyId: cid, id: accountId, asOf: today });
    if (!ledger) throw new Error("FX agent ledger account is missing");
    const current = toMoney(ledger.historicalBaseClosing);
    const previous = toMoney(String(account.openingUsd));
    await requireChangedBalance(tx, { previous, expectedOpeningUsd, current, expectedLedgerBookUsd });
    await tx.execute(sql`
            UPDATE factory_fx_agent_wallets
            SET opening_usd = ${current.toFixed(6)}, activated_on = ${today}::date
            WHERE id = ${walletId} AND company_id = ${cid}
          `);
    await logAudit(
      {
        userId: String(sessionUserId || "unknown"),
        username: sessionUsername || "unknown",
        companyId: cid,
        action: "repair",
        tableName: "factory_fx_agent_wallets",
        recordId: walletId,
        recordIdentifier: String(account.accountName),
        changes: {
          opening_usd: { old: previous.toFixed(6), new: current.toFixed(6) },
          activated_on: { old: String(account.activatedOn).slice(0, 10), new: today },
          reason: { old: null, new: reason },
        },
      },
      tx
    );
    return { walletId, openingUsd: current.toFixed(6), activatedOn: today };
  });
}
