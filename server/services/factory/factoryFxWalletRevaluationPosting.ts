import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import { loadBalanceRows } from "../accounting/balances/ledgerBalanceEngine";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { postErpEntriesTx } from "../accounting/erpVoucherPosting";
import { ensureSystemAccounts } from "../accounting/systemAccounts";
import { retireVouchersTx, type VoucherRetirementActor } from "../accounting/voucherRetirement";
import { removeFactoryDaybookMirrorTx } from "../accounting/factoryDaybookMirrorRemoval";
import { fxAgentTablesExist, loadFxAgentWallets, loadFxAgentWalletState } from "./fxAgentWalletDb";
import { loadFactoryWalletRevaluations } from "./factoryFxWalletRevaluationEvidence";
import {
  FACTORY_WALLET_REVALUATION_SOURCE,
  buildFactoryWalletRevaluationEntries,
  planFactoryWalletRevaluation,
} from "./factoryFxWalletRevaluationPlan";
import { storedFactoryFxRateOnOrBefore } from "./factoryFxRateOnDate";
import {
  FACTORY_FX_WALLET_MISSING,
  FACTORY_FX_CONFIRMED_RATE_REQUIRED,
  FACTORY_FX_LEDGER_UNAVAILABLE,
  FACTORY_FX_REPLACEMENT_CHANGED,
  FACTORY_FX_GAIN_LOSS_ACCOUNT_UNAVAILABLE,
  FACTORY_FX_UNEXPECTED_REPLAY,
  factoryWalletRevaluationNarration,
} from "./factoryFxWalletRevaluationMessages";

/** Only the wallet's own current-day source journal may be replaced. */
export async function refreshFactoryWalletRevaluationsTx(
  tx: DbTransaction,
  input: { companyId: number; actor: VoucherRetirementActor; walletId?: number }
): Promise<void> {
  if (!(await fxAgentTablesExist(tx))) return;
  const { companyId, actor } = input;
  const date = await companyBusinessDate(companyId, tx);
  const wallets = (await loadFxAgentWallets(companyId, date, tx))
    .filter((wallet) => input.walletId === undefined || input.walletId === wallet.id)
    .sort((a, b) => a.id - b.id);

  for (const wallet of wallets) {
    // The native wallet conversion, settlement, reversal and cancellation
    // paths already lock this row. Re-read both state and ledger under it.
    const locked = await tx.execute(sql`
      SELECT id FROM factory_fx_agent_wallets
      WHERE company_id = ${companyId} AND id = ${wallet.id} FOR UPDATE
    `);
    if (locked.rows.length !== 1) throw new Error(FACTORY_FX_WALLET_MISSING);
    const { state } = await loadFxAgentWalletState(wallet, date, tx);
    const active = await loadFactoryWalletRevaluations(tx, wallet, date);
    if (toMoney(state.eur).isZero() && !active.length) continue;
    const rate = await storedFactoryFxRateOnOrBefore(tx, companyId, "EUR", date, "manual");
    if (!rate) {
      if (active.length) throw new Error(FACTORY_FX_CONFIRMED_RATE_REQUIRED);
      continue;
    }
    const [ledger] = await loadBalanceRows(tx, {
      companyId,
      asOf: date,
      kind: "ledger",
      ids: [wallet.ledgerAccountId],
    });
    if (!ledger || ledger.deleted) throw new Error(FACTORY_FX_LEDGER_UNAVAILABLE);
    // A cent-rounded posting may differ from six-decimal cost evidence.
    // Only accept cumulative rounding when each posted line proves it.
    const proof = await tx.execute(sql`
      SELECT COALESCE(bool_and(
        ROUND(COALESCE(ve.base_debit_amount, ve.debit_amount), 2) = ve.debit_amount AND
        ROUND(COALESCE(ve.base_credit_amount, ve.credit_amount), 2) = ve.credit_amount
      ), true) AS "roundingOnly"
      FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id = v.id
      WHERE v.company_id = ${companyId} AND v.deleted_at IS NULL AND v.optional = false
        AND COALESCE(v.effective_date, v.voucher_date) <= ${date}::date
        AND ve.ledger_account_id = ${wallet.ledgerAccountId}
    `);
    const plan = planFactoryWalletRevaluation({
      state,
      date,
      rateUsdPerEur: rate.rate,
      postedUsd: ledger.masterOpening.plus(ledger.periodDebit).minus(ledger.periodCredit),
      preciseUsd: ledger.masterOpening.plus(ledger.baseMovement),
      roundingOnly: proof.rows[0]?.roundingOnly === true,
      revaluations: active,
    });
    if (!plan.changed) continue;

    const sourceId = `${wallet.id}:${date}`;
    // The period-open trigger and central posting validation run in this
    // same transaction. A failed replacement cannot retire a live journal.
    if (plan.retireVoucherId !== null) {
      const retired = await retireVouchersTx(tx, {
        companyId,
        voucherIds: [plan.retireVoucherId],
        reason: "factory-fx-wallet-revaluation-replaced",
        actor,
        factoryWalletRevaluationSourceId: sourceId,
      });
      if (retired.length !== 1 || retired[0].alreadyDeleted) throw new Error(FACTORY_FX_REPLACEMENT_CHANGED);
      await removeFactoryDaybookMirrorTx({ tx, companyId, voucherId: plan.retireVoucherId });
    }
    if (toMoney(plan.adjustmentUsd).isZero()) continue;
    const status = (await ensureSystemAccounts(tx, companyId, ["FX-REVALUATION"]))[0];
    if (!status || !("accountId" in status) || !["ok", "created", "reused_by_name"].includes(status.state)) {
      throw new Error(FACTORY_FX_GAIN_LOSS_ACCOUNT_UNAVAILABLE);
    }
    const result = await postErpEntriesTx(tx, {
      companyId,
      voucherType: "Journal",
      voucherDate: date,
      effectiveDate: date,
      description: factoryWalletRevaluationNarration(wallet.accountName, rate.rate),
      currency: "USD",
      sourceModule: "FACTORY",
      source: { type: FACTORY_WALLET_REVALUATION_SOURCE, id: sourceId },
      actor: { ...actor, reason: "Automatic native-zero EUR wallet revaluation" },
      entries: buildFactoryWalletRevaluationEntries({
        walletLedgerId: wallet.ledgerAccountId,
        fxLedgerId: status.accountId,
        adjustmentUsd: plan.adjustmentUsd,
        rateUsdPerEur: rate.rate,
      }),
    });
    if (result.replayed) throw new Error(FACTORY_FX_UNEXPECTED_REPLAY);
  }
}
