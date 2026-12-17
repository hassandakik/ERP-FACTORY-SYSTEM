import type { Express } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { getClientDate } from "../../../lib/dateUtils";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { validateRequest, emptyQuery, stringParam } from "../../../lib/validateRequest";
import { toMoney } from "../../../lib/money";
import { getFxAgentWalletSnapshot, loadFxAgentWallets } from "../../../services/factory/fxAgentWalletDb";
import { refreshWalletRevaluationsForSessionTx } from "../../../services/factory/factoryFxWalletRevaluationPosting";
import { postFactoryVoucherTx, factorySessionActor } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { company, ROLES } from "./fxAgentWalletRoutesHelpers";

const amount = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/);
const input = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    usd: amount, eur: amount,
    sourceId: z.number().int().positive().optional(),
    voucherId: z.number().int().positive().optional(),
    requestKey: z.string().regex(/^[A-Za-z0-9._:-]{8,80}$/),
  }).refine(v => Boolean(v.sourceId) !== Boolean(v.voucherId), "Provide a source or an existing payment"),
};

export function registerFxAgentWalletFundingRoutes(app: Express) {
  app.post("/api/factory/fx-agent-wallets/:id/fund-eur", requireAuth, requireRole(...ROLES),
    validateRequest(input), async (req, res) => {
      try {
        const cid = company(req), walletId = Number(req.params.id), today = getClientDate(req);
        const { sourceId, voucherId, requestKey } = req.body;
        const usd = toMoney(req.body.usd), eur = toMoney(req.body.eur);
        if (!cid || !Number.isSafeInteger(walletId) || walletId <= 0 || usd.lte(0) || eur.lte(0))
          throw new Error("Positive USD and EUR amounts and a valid wallet are required");
        const fx = usd.div(eur).toFixed(10);
        const result = await db.transaction(async tx => {
          const locked = await tx.execute(sql`SELECT id FROM factory_fx_agent_wallets
            WHERE company_id = ${cid} AND id = ${walletId} FOR UPDATE`);
          if (!locked.rows.length) throw new Error("FX wallet not found");
          const wallet = (await loadFxAgentWallets(cid, today, tx)).find(w => w.id === walletId);
          if (!wallet) throw new Error("FX wallet inactive");
          const prior = await tx.execute(sql`SELECT op.id, op.voucher_id AS "voucherId", op.wallet_id AS "walletId",
            op.source_amount::text AS usd, op.target_amount::text AS eur, op.kind,
            (SELECT ve.ledger_account_id FROM voucher_entries ve WHERE ve.voucher_id=op.voucher_id
              AND ve.credit_amount > 0 LIMIT 1) AS "sourceId"
            FROM factory_fx_agent_wallet_operations op WHERE op.company_id=${cid}
            AND (op.request_key=${requestKey} OR op.voucher_id=${voucherId ?? null})`);
          if (prior.rows.length) {
            const p = prior.rows[0];
            if (prior.rows.length !== 1 || p.kind !== "USD_TO_EUR" || !p.voucherId ||
                Number(p.walletId) !== walletId || !usd.eq(String(p.usd)) || !eur.eq(String(p.eur)) ||
                (voucherId ? Number(p.voucherId) !== voucherId : Number(p.sourceId) !== sourceId))
              throw new Error("Payment or request already linked to another wallet operation");
            return { id: Number(p.id), voucherId: Number(p.voucherId), replayed: true };
          }
          const snapshot = await getFxAgentWalletSnapshot(wallet, today, tx);
          let postedId: number, date = today, actualSource = sourceId;
          if (voucherId) {
            const header = await tx.execute(sql`SELECT id, voucher_date::text AS date,
              COALESCE(effective_date,voucher_date)::text AS "effectiveDate"
              FROM vouchers WHERE id=${voucherId} AND company_id=${cid} AND deleted_at IS NULL
              AND optional=false AND voucher_type='Payment' AND currency='USD' FOR UPDATE`);
            if (!header.rows.length) throw new Error("Select an active posted USD Payment voucher");
            date = String(header.rows[0].effectiveDate).slice(0,10);
            if (date < wallet.activatedOn || date > today || date !== String(header.rows[0].date).slice(0,10))
              throw new Error("Payment date is outside the eligible wallet period");
            const legs = await tx.execute(sql`SELECT ledger_account_id AS "ledgerId",
              transaction_currency AS currency, debit_amount::text AS debit, credit_amount::text AS credit
              FROM voucher_entries WHERE voucher_id=${voucherId} ORDER BY id FOR UPDATE`);
            const debit = legs.rows.find(l => Number(l.ledgerId) === wallet.ledgerAccountId &&
              l.currency === "USD" && usd.eq(String(l.debit)) && toMoney(String(l.credit)).isZero());
            const credit = legs.rows.find(l => l.ledgerId && Number(l.ledgerId) !== wallet.ledgerAccountId &&
              l.currency === "USD" && usd.eq(String(l.credit)) && toMoney(String(l.debit)).isZero());
            if (legs.rows.length !== 2 || !debit || !credit || usd.minus(snapshot.bookDifferenceUsd).abs().gt("0.01"))
              throw new Error("Voucher must be the exact unmatched USD transfer into this wallet");
            actualSource = Number(credit.ledgerId);
            postedId = voucherId;
          } else {
            if (!snapshot.synchronized) throw new Error("Reconcile the existing unmatched ledger movement first");
            postedId = 0;
          }
          if (snapshot.latestOperationDate && date < snapshot.latestOperationDate)
            throw new Error("A later wallet operation exists; review the historical ledger before funding");
          await tx.execute(sql`SELECT erp_assert_accounting_date_open(${cid}, ${date}::date)`);
          const source = await tx.execute(sql`SELECT a.id FROM ledger_accounts a WHERE a.id=${actualSource}
            AND a.company_id=${cid} AND a.active=true AND a.deleted_at IS NULL
            AND upper(COALESCE(a.opening_balance_currency,'USD'))='USD'
            AND a.id<>${wallet.ledgerAccountId} AND NOT EXISTS (
              SELECT 1 FROM factory_fx_agent_wallets w WHERE w.company_id=${cid} AND w.ledger_account_id=a.id)
            FOR UPDATE`);
          if (!source.rows.length) throw new Error("Choose an active, separate USD ledger source");
          if (!voucherId) {
            const posted = await postFactoryVoucherTx(tx, {
              companyId: cid, voucherType: "Payment", voucherDate: date, currency: "USD",
              source: { sourceType: "factory-fx-agent-funding", sourceId: requestKey },
              description: `USD to EUR wallet transfer: EUR ${eur.toFixed(2)} at ${fx}`,
              actor: factorySessionActor(req),
              lines: [{ ledgerAccountId: wallet.ledgerAccountId, debit: usd.toFixed(2) },
                { ledgerAccountId: actualSource, credit: usd.toFixed(2) }],
            });
            postedId = posted.voucher.id;
          }
          const inserted = await tx.execute(sql`INSERT INTO factory_fx_agent_wallet_operations
            (company_id,wallet_id,effective_date,kind,source_currency,source_amount,target_currency,target_amount,
              rate_usd_per_eur,source_book_usd,voucher_id,request_key,narration,created_by)
            VALUES (${cid},${walletId},${date},'USD_TO_EUR','USD',${usd.toFixed(6)},'EUR',${eur.toFixed(6)},
              ${fx},${usd.toFixed(6)},${postedId},${requestKey},'USD payment funding EUR wallet',${req.session.username || "unknown"})
            RETURNING id`);
          const after = await getFxAgentWalletSnapshot(wallet, today, tx);
          if (!after.synchronized) throw new Error("Funding would leave the wallet out of balance");
          await refreshWalletRevaluationsForSessionTx(tx, req.session, cid, walletId);
          return { id: Number(inserted.rows[0].id), voucherId: postedId, replayed: false };
        });
        res.status(201).json(result);
      } catch (error) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    });
}
