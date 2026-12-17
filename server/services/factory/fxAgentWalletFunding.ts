import { sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import { db, type DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import type { PostingActor } from "../accounting/centralPostingEngine";
import {
  getFxAgentWalletSnapshot,
  loadFxAgentWallets,
  type FxAgentWalletRow,
  type FxAgentWalletSnapshot,
} from "./fxAgentWalletDb";
import { refreshWalletRevaluationsForSessionTx } from "./factoryFxWalletRevaluationPosting";
import { postFactoryVoucherTx } from "./factory-voucher-posting/factoryVoucherPosting";

/** One USD-to-EUR wallet funding request, already validated by the route. */
export interface FxWalletFundingRequest {
  companyId: number;
  walletId: number;
  today: string;
  usd: Decimal;
  eur: Decimal;
  sourceId?: number;
  voucherId?: number;
  requestKey: string;
  actor: PostingActor;
  session: { userId?: string | number | null; username?: string | null };
}

export interface FxWalletFundingResult {
  id: number;
  voucherId: number;
  replayed: boolean;
}

async function lockActiveWallet(tx: DbTransaction, request: FxWalletFundingRequest): Promise<FxAgentWalletRow> {
  const { companyId: cid, walletId, today } = request;
  const locked = await tx.execute(sql`SELECT id FROM factory_fx_agent_wallets
    WHERE company_id = ${cid} AND id = ${walletId} FOR UPDATE`);
  if (!locked.rows.length) throw new Error("FX wallet not found");
  const wallet = (await loadFxAgentWallets(cid, today, tx)).find((w) => w.id === walletId);
  if (!wallet) throw new Error("FX wallet inactive");
  return wallet;
}

/** True when an earlier operation is this same USD_TO_EUR funding of this wallet. */
function samePriorFunding(p: Record<string, unknown>, request: FxWalletFundingRequest): boolean {
  const { walletId, voucherId, sourceId, usd, eur } = request;
  return (
    p.kind === "USD_TO_EUR" &&
    Boolean(p.voucherId) &&
    Number(p.walletId) === walletId &&
    usd.eq(String(p.usd)) &&
    eur.eq(String(p.eur)) &&
    (voucherId ? Number(p.voucherId) === voucherId : Number(p.sourceId) === sourceId)
  );
}

async function priorFunding(tx: DbTransaction, request: FxWalletFundingRequest): Promise<FxWalletFundingResult | null> {
  const { companyId: cid, requestKey, voucherId } = request;
  const prior = await tx.execute(sql`SELECT op.id, op.voucher_id AS "voucherId", op.wallet_id AS "walletId",
    op.source_amount::text AS usd, op.target_amount::text AS eur, op.kind,
    (SELECT ve.ledger_account_id FROM voucher_entries ve WHERE ve.voucher_id=op.voucher_id
      AND ve.credit_amount > 0 LIMIT 1) AS "sourceId"
    FROM factory_fx_agent_wallet_operations op WHERE op.company_id=${cid}
    AND (op.request_key=${requestKey} OR op.voucher_id=${voucherId ?? null})`);
  if (!prior.rows.length) return null;
  const p = prior.rows[0];
  if (prior.rows.length !== 1 || !samePriorFunding(p, request))
    throw new Error("Payment or request already linked to another wallet operation");
  return { id: Number(p.id), voucherId: Number(p.voucherId), replayed: true };
}

async function existingPaymentDate(
  tx: DbTransaction,
  request: FxWalletFundingRequest,
  voucherId: number,
  wallet: FxAgentWalletRow
) {
  const header = await tx.execute(sql`SELECT id, voucher_date::text AS date,
    COALESCE(effective_date,voucher_date)::text AS "effectiveDate"
    FROM vouchers WHERE id=${voucherId} AND company_id=${request.companyId} AND deleted_at IS NULL
    AND optional=false AND voucher_type='Payment' AND currency='USD' FOR UPDATE`);
  if (!header.rows.length) throw new Error("Select an active posted USD Payment voucher");
  const date = String(header.rows[0].effectiveDate).slice(0, 10);
  if (date < wallet.activatedOn || date > request.today || date !== String(header.rows[0].date).slice(0, 10))
    throw new Error("Payment date is outside the eligible wallet period");
  return date;
}

/** Validates an existing USD payment into the wallet and returns its date and source ledger. */
async function existingPayment(
  tx: DbTransaction,
  request: FxWalletFundingRequest,
  voucherId: number,
  wallet: FxAgentWalletRow,
  snapshot: FxAgentWalletSnapshot
) {
  const { usd } = request;
  const date = await existingPaymentDate(tx, request, voucherId, wallet);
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
  return { date, sourceId: Number(credit.ledgerId) };
}

async function assertFundingSource(
  tx: DbTransaction,
  cid: number,
  sourceId: number | undefined,
  wallet: FxAgentWalletRow
) {
  const source = await tx.execute(sql`SELECT a.id FROM ledger_accounts a WHERE a.id=${sourceId}
    AND a.company_id=${cid} AND a.active=true AND a.deleted_at IS NULL
    AND upper(COALESCE(a.opening_balance_currency,'USD'))='USD'
    AND a.id<>${wallet.ledgerAccountId} AND NOT EXISTS (
      SELECT 1 FROM factory_fx_agent_wallets w WHERE w.company_id=${cid} AND w.ledger_account_id=a.id)
    FOR UPDATE`);
  if (!source.rows.length) throw new Error("Choose an active, separate USD ledger source");
}

async function postFundingPayment(
  tx: DbTransaction,
  request: FxWalletFundingRequest,
  wallet: FxAgentWalletRow,
  date: string,
  sourceId: number | undefined
) {
  const { usd, eur } = request;
  const fx = usd.div(eur).toFixed(10);
  const posted = await postFactoryVoucherTx(tx, {
    companyId: request.companyId,
    voucherType: "Payment",
    voucherDate: date,
    currency: "USD",
    source: { sourceType: "factory-fx-agent-funding", sourceId: request.requestKey },
    description: `USD to EUR wallet transfer: EUR ${eur.toFixed(2)} at ${fx}`,
    actor: request.actor,
    lines: [
      { ledgerAccountId: wallet.ledgerAccountId, debit: usd.toFixed(2) },
      { ledgerAccountId: sourceId, credit: usd.toFixed(2) },
    ],
  });
  return posted.voucher.id;
}

async function insertFundingOperation(
  tx: DbTransaction,
  request: FxWalletFundingRequest,
  date: string,
  postedId: number
) {
  const { companyId: cid, walletId, usd, eur, requestKey } = request;
  const fx = usd.div(eur).toFixed(10);
  const inserted = await tx.execute(sql`INSERT INTO factory_fx_agent_wallet_operations
    (company_id,wallet_id,effective_date,kind,source_currency,source_amount,target_currency,target_amount,
      rate_usd_per_eur,source_book_usd,voucher_id,request_key,narration,created_by)
    VALUES (${cid},${walletId},${date},'USD_TO_EUR','USD',${usd.toFixed(6)},'EUR',${eur.toFixed(6)},
      ${fx},${usd.toFixed(6)},${postedId},${requestKey},'USD payment funding EUR wallet',${request.session.username || "unknown"})
    RETURNING id`);
  return Number(inserted.rows[0].id);
}

async function fundWalletTx(tx: DbTransaction, request: FxWalletFundingRequest): Promise<FxWalletFundingResult> {
  const { companyId: cid, walletId, today, voucherId } = request;
  const wallet = await lockActiveWallet(tx, request);
  const replay = await priorFunding(tx, request);
  if (replay) return replay;
  const snapshot = await getFxAgentWalletSnapshot(wallet, today, tx);
  let date = today,
    actualSource = request.sourceId;
  if (voucherId) {
    ({ date, sourceId: actualSource } = await existingPayment(tx, request, voucherId, wallet, snapshot));
  } else if (!snapshot.synchronized) throw new Error("Reconcile the existing unmatched ledger movement first");
  if (snapshot.latestOperationDate && date < snapshot.latestOperationDate)
    throw new Error("A later wallet operation exists; review the historical ledger before funding");
  await tx.execute(sql`SELECT erp_assert_accounting_date_open(${cid}, ${date}::date)`);
  await assertFundingSource(tx, cid, actualSource, wallet);
  const postedId = voucherId ? voucherId : await postFundingPayment(tx, request, wallet, date, actualSource);
  const id = await insertFundingOperation(tx, request, date, postedId);
  const after = await getFxAgentWalletSnapshot(wallet, today, tx);
  if (!after.synchronized) throw new Error("Funding would leave the wallet out of balance");
  await refreshWalletRevaluationsForSessionTx(tx, request.session, cid, walletId);
  return { id, voucherId: postedId, replayed: false };
}

/**
 * Funds an FX agent EUR wallet from USD in one transaction: either posts a new
 * USD Payment from the chosen source ledger, or links an existing exact USD
 * transfer into the wallet, then records the USD_TO_EUR wallet operation.
 * A repeated request key (or already linked payment) replays the earlier result.
 */
export function fundFxAgentWalletEur(request: FxWalletFundingRequest): Promise<FxWalletFundingResult> {
  return db.transaction((tx) => fundWalletTx(tx, request));
}
