import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import { getFxAgentWalletSnapshot, loadFxAgentWallets, type FxAgentWalletRow } from "./fxAgentWalletDb";
import { refreshWalletRevaluationsForSessionTx } from "./factoryFxWalletRevaluationPosting";
import { postFactoryVoucherTx, factorySessionActor } from "./factory-voucher-posting/factoryVoucherPosting";

export interface FxAgentWalletFundingInput {
  cid: number;
  walletId: number;
  today: string;
  usd: Decimal;
  eur: Decimal;
  fx: string;
  sourceId?: number;
  voucherId?: number;
  requestKey: string;
  session: { userId?: string | number | null; username?: string | null };
}

type WalletSnapshot = Awaited<ReturnType<typeof getFxAgentWalletSnapshot>>;
type QueryRow = Record<string, unknown>;
/** The payment voucher, its accounting date and USD source ledger for one funding. */
type FundingPayment = { postedId: number; date: string; actualSource: number | undefined };

/** Locks the company's wallet row and returns it when the wallet is active on `today`. */
async function lockActiveWallet(tx: DbTransaction, { cid, walletId, today }: FxAgentWalletFundingInput) {
  const locked = await tx.execute(sql`SELECT id FROM factory_fx_agent_wallets
      WHERE company_id = ${cid} AND id = ${walletId} FOR UPDATE`);
  if (!locked.rows.length) throw new Error("FX wallet not found");
  const wallet = (await loadFxAgentWallets(cid, today, tx)).find((w) => w.id === walletId);
  if (!wallet) throw new Error("FX wallet inactive");
  return wallet;
}

/** True when the single recorded operation is this exact USD_TO_EUR funding of this wallet. */
function priorMatchesRequest(rows: QueryRow[], input: FxAgentWalletFundingInput) {
  const { walletId, usd, eur, sourceId, voucherId } = input;
  const p = rows[0];
  return !(
    rows.length !== 1 ||
    p.kind !== "USD_TO_EUR" ||
    !p.voucherId ||
    Number(p.walletId) !== walletId ||
    !usd.eq(String(p.usd)) ||
    !eur.eq(String(p.eur)) ||
    (voucherId ? Number(p.voucherId) !== voucherId : Number(p.sourceId) !== sourceId)
  );
}

/** The recorded operation for a repeated request key or voucher, or null for a new funding. */
async function replayedFunding(tx: DbTransaction, input: FxAgentWalletFundingInput) {
  const { cid, voucherId, requestKey } = input;
  const prior = await tx.execute(sql`SELECT op.id, op.voucher_id AS "voucherId", op.wallet_id AS "walletId",
      op.source_amount::text AS usd, op.target_amount::text AS eur, op.kind,
      (SELECT ve.ledger_account_id FROM voucher_entries ve WHERE ve.voucher_id=op.voucher_id
        AND ve.credit_amount > 0 LIMIT 1) AS "sourceId"
      FROM factory_fx_agent_wallet_operations op WHERE op.company_id=${cid}
      AND (op.request_key=${requestKey} OR op.voucher_id=${voucherId ?? null})`);
  if (!prior.rows.length) return null;
  if (!priorMatchesRequest(prior.rows, input))
    throw new Error("Payment or request already linked to another wallet operation");
  const p = prior.rows[0];
  return { id: Number(p.id), voucherId: Number(p.voucherId), replayed: true };
}

/** Locks an existing posted USD Payment and returns its effective date when it lies in the wallet period. */
async function eligiblePaymentDate(tx: DbTransaction, input: FxAgentWalletFundingInput, wallet: FxAgentWalletRow) {
  const { cid, today, voucherId } = input;
  const header = await tx.execute(sql`SELECT id, voucher_date::text AS date,
        COALESCE(effective_date,voucher_date)::text AS "effectiveDate"
        FROM vouchers WHERE id=${voucherId} AND company_id=${cid} AND deleted_at IS NULL
        AND optional=false AND voucher_type='Payment' AND currency='USD' FOR UPDATE`);
  if (!header.rows.length) throw new Error("Select an active posted USD Payment voucher");
  const date = String(header.rows[0].effectiveDate).slice(0, 10);
  if (date < wallet.activatedOn || date > today || date !== String(header.rows[0].date).slice(0, 10))
    throw new Error("Payment date is outside the eligible wallet period");
  return date;
}

/** Links an existing Payment that is exactly the wallet's unmatched USD transfer. */
async function linkedPayment(
  tx: DbTransaction,
  input: FxAgentWalletFundingInput,
  wallet: FxAgentWalletRow,
  snapshot: WalletSnapshot,
  voucherId: number
): Promise<FundingPayment> {
  const { usd } = input;
  const date = await eligiblePaymentDate(tx, input, wallet);
  const legs = await tx.execute(sql`SELECT ledger_account_id AS "ledgerId",
        transaction_currency AS currency, debit_amount::text AS debit, credit_amount::text AS credit
        FROM voucher_entries WHERE voucher_id=${voucherId} ORDER BY id FOR UPDATE`);
  const debit = legs.rows.find(
    (l) =>
      Number(l.ledgerId) === wallet.ledgerAccountId &&
      l.currency === "USD" &&
      usd.eq(String(l.debit)) &&
      toMoney(String(l.credit)).isZero()
  );
  const credit = legs.rows.find(
    (l) =>
      l.ledgerId &&
      Number(l.ledgerId) !== wallet.ledgerAccountId &&
      l.currency === "USD" &&
      usd.eq(String(l.credit)) &&
      toMoney(String(l.debit)).isZero()
  );
  if (legs.rows.length !== 2 || !debit || !credit || usd.minus(snapshot.bookDifferenceUsd).abs().gt("0.01"))
    throw new Error("Voucher must be the exact unmatched USD transfer into this wallet");
  return { postedId: voucherId, date, actualSource: Number(credit.ledgerId) };
}

/** A new Payment is posted later; the wallet must already agree with its ledger. */
function newPayment(input: FxAgentWalletFundingInput, snapshot: WalletSnapshot): FundingPayment {
  if (!snapshot.synchronized) throw new Error("Reconcile the existing unmatched ledger movement first");
  return { postedId: 0, date: input.today, actualSource: input.sourceId };
}

/** Locks the USD source ledger: active, USD, not the wallet and not another FX wallet. */
async function assertSourceLedger(
  tx: DbTransaction,
  cid: number,
  actualSource: number | undefined,
  wallet: FxAgentWalletRow
) {
  const source = await tx.execute(sql`SELECT a.id FROM ledger_accounts a WHERE a.id=${actualSource}
      AND a.company_id=${cid} AND a.active=true AND a.deleted_at IS NULL
      AND upper(COALESCE(a.opening_balance_currency,'USD'))='USD'
      AND a.id<>${wallet.ledgerAccountId} AND NOT EXISTS (
        SELECT 1 FROM factory_fx_agent_wallets w WHERE w.company_id=${cid} AND w.ledger_account_id=a.id)
      FOR UPDATE`);
  if (!source.rows.length) throw new Error("Choose an active, separate USD ledger source");
}

/** Posts the new USD Payment from the source ledger into the wallet ledger. */
async function postFundingVoucher(
  tx: DbTransaction,
  input: FxAgentWalletFundingInput,
  wallet: FxAgentWalletRow,
  { date, actualSource }: FundingPayment
) {
  const { cid, usd, eur, fx, requestKey, session } = input;
  const posted = await postFactoryVoucherTx(tx, {
    companyId: cid,
    voucherType: "Payment",
    voucherDate: date,
    currency: "USD",
    source: { sourceType: "factory-fx-agent-funding", sourceId: requestKey },
    description: `USD to EUR wallet transfer: EUR ${eur.toFixed(2)} at ${fx}`,
    actor: factorySessionActor({ session }),
    lines: [
      { ledgerAccountId: wallet.ledgerAccountId, debit: usd.toFixed(2) },
      { ledgerAccountId: actualSource, credit: usd.toFixed(2) },
    ],
  });
  return posted.voucher.id;
}

/** Records the USD_TO_EUR wallet operation against the posted or linked Payment. */
async function insertFundingOperation(
  tx: DbTransaction,
  input: FxAgentWalletFundingInput,
  date: string,
  postedId: number
) {
  const { cid, walletId, usd, eur, fx, requestKey, session } = input;
  const inserted = await tx.execute(sql`INSERT INTO factory_fx_agent_wallet_operations
      (company_id,wallet_id,effective_date,kind,source_currency,source_amount,target_currency,target_amount,
        rate_usd_per_eur,source_book_usd,voucher_id,request_key,narration,created_by)
      VALUES (${cid},${walletId},${date},'USD_TO_EUR','USD',${usd.toFixed(6)},'EUR',${eur.toFixed(6)},
        ${fx},${usd.toFixed(6)},${postedId},${requestKey},'USD payment funding EUR wallet',${session.username || "unknown"})
      RETURNING id`);
  return Number(inserted.rows[0].id);
}

/**
 * Fund an FX agent EUR wallet from USD in one transaction
 * (POST /api/factory/fx-agent-wallets/:id/fund-eur): either posts a new USD
 * Payment or links an existing exact unmatched USD Payment, records the
 * USD_TO_EUR wallet operation and refreshes the wallet revaluation. A repeated
 * request key or voucher replays the recorded operation.
 */
export async function fundFxAgentWalletEur(input: FxAgentWalletFundingInput) {
  const { cid, walletId, today, voucherId, session } = input;
  return db.transaction(async (tx) => {
    const wallet = await lockActiveWallet(tx, input);
    const replayed = await replayedFunding(tx, input);
    if (replayed) return replayed;
    const snapshot = await getFxAgentWalletSnapshot(wallet, today, tx);
    const payment = voucherId
      ? await linkedPayment(tx, input, wallet, snapshot, voucherId)
      : newPayment(input, snapshot);
    const { date } = payment;
    if (snapshot.latestOperationDate && date < snapshot.latestOperationDate)
      throw new Error("A later wallet operation exists; review the historical ledger before funding");
    await tx.execute(sql`SELECT erp_assert_accounting_date_open(${cid}, ${date}::date)`);
    await assertSourceLedger(tx, cid, payment.actualSource, wallet);
    const postedId = voucherId ? payment.postedId : await postFundingVoucher(tx, input, wallet, payment);
    const id = await insertFundingOperation(tx, input, date, postedId);
    const after = await getFxAgentWalletSnapshot(wallet, today, tx);
    if (!after.synchronized) throw new Error("Funding would leave the wallet out of balance");
    await refreshWalletRevaluationsForSessionTx(tx, session, cid, walletId);
    return { id, voucherId: postedId, replayed: false };
  });
}
