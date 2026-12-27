import { registerFxAgentWalletFundingRoutes } from "./fxAgentWalletFundingRoutes";
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../../db";
import { refreshWalletRevaluationsForSessionTx } from "../../../services/factory/factoryFxWalletRevaluationPosting";
import { requireAuth, requireRole } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { convertWalletInput, rebaselineWalletInput } from "./fxAgentWalletRouteSchemas";
import { getClientDate } from "../../../lib/dateUtils";
import { getErrorMessage } from "../../../lib/httpHandlers";

import { toMoney } from "../../../lib/money";

import { getFxAgentWalletSnapshot, loadFxAgentWallets } from "../../../services/factory/fxAgentWalletDb";
import { conversionPreview } from "../../../services/factory/fxAgentWalletState";
import { company, dateOf } from "./fxAgentWalletRoutesHelpers";
import { ROLES, positive, rate } from "../../../services/factory/fx-agent-wallet/fxAgentWalletHelpers";
import { registerFxAgentWalletListAndCreateRoutes } from "./registerFxAgentWalletListAndCreateRoutes";
import { rebaselineFxAgentWallet } from "../../../services/factory/fx-agent-wallet/rebaselineFxAgentWallet";

export function registerFactoryFxAgentWalletRoutes(app: Express) {
  registerFxAgentWalletListAndCreateRoutes(app);
  registerFxAgentWalletFundingRoutes(app);
  // An unused wallet is just a snapshot. If the USD ledger changed after
  // activation, explicitly restart its baseline rather than mislabeling the
  // difference as EUR or silently ignoring posted vouchers.
  app.post(
    "/api/factory/fx-agent-wallets/:id/rebaseline",
    requireAuth,
    requireRole(...ROLES),
    validateRequest(rebaselineWalletInput),
    async (req: Request, res: Response) => {
      try {
        const cid = company(req);
        const walletId = Number(req.params.id);
        const reason = String(req.body?.reason ?? "").trim();
        const expectedOpeningUsd = String(req.body?.expectedOpeningUsd ?? "");
        const expectedLedgerBookUsd = String(req.body?.expectedLedgerBookUsd ?? "");
        if (
          !cid ||
          !Number.isSafeInteger(walletId) ||
          walletId <= 0 ||
          !reason ||
          reason.length > 500 ||
          !/^\d+(?:\.\d{1,6})?$/.test(expectedOpeningUsd) ||
          !/^\d+(?:\.\d{1,6})?$/.test(expectedLedgerBookUsd) ||
          req.body?.confirmUsdSource !== true
        ) {
          return res
            .status(400)
            .json({ message: "Confirm the updated USD ledger balance and give a reason (max 500 characters)" });
        }
        const today = getClientDate(req);
        const saved = await rebaselineFxAgentWallet({
          walletId,
          cid,
          today,
          expectedOpeningUsd,
          expectedLedgerBookUsd,
          reason,
          sessionUserId: req.session.userId,
          sessionUsername: req.session.username,
        });
        return res.json(saved);
      } catch (error) {
        return res.status(409).json({ message: getErrorMessage(error) });
      }
    }
  );
  registerWalletConversionRoute(app);
}

/** A repeated request key replays its own conversion and refuses any other. */
async function replayedConversionIdTx(
  tx: DbTransaction,
  { cid, walletId, key, usd, fx }: { cid: number; walletId: number; key: string; usd: string; fx: string }
): Promise<number | null> {
  const already = await tx.execute(sql`
  SELECT id, wallet_id AS "walletId", source_amount::text AS usd,
         rate_usd_per_eur::text AS rate, kind
  FROM factory_fx_agent_wallet_operations WHERE company_id = ${cid} AND request_key = ${key}`);
  if (!already.rows.length) return null;
  const row = already.rows[0];
  if (
    Number(row.walletId) !== walletId ||
    row.kind !== "USD_TO_EUR" ||
    !toMoney(String(row.usd)).eq(usd) ||
    !toMoney(String(row.rate)).eq(fx)
  )
    throw new Error("This request key already belongs to a different conversion");
  return Number(row.id);
}

function registerWalletConversionRoute(app: Express) {
  app.post(
    "/api/factory/fx-agent-wallets/:id/convert",
    requireAuth,
    requireRole(...ROLES),
    validateRequest(convertWalletInput),
    async (req: Request, res: Response) => {
      try {
        const cid = company(req),
          walletId = Number(req.params.id);
        const usd = positive(req.body?.usdAmount),
          fx = rate(req.body?.rateUsdPerEur),
          date = dateOf(req);
        const key = String(req.body?.requestKey || "");
        if (!cid || !Number.isSafeInteger(walletId) || walletId <= 0 || !/^[A-Za-z0-9._:-]{8,100}$/.test(key))
          throw new Error("Invalid company, wallet or idempotency key");
        const saved = await db.transaction(async (tx) => {
          const locked = await tx.execute(sql`
          SELECT id FROM factory_fx_agent_wallets WHERE company_id = ${cid} AND id = ${walletId} FOR UPDATE`);
          if (!locked.rows.length) throw new Error("FX agent wallet not found");
          const replayedId = await replayedConversionIdTx(tx, { cid, walletId, key, usd, fx });
          if (replayedId !== null) return { id: replayedId, replayed: true };
          const wallet = (await loadFxAgentWallets(cid, undefined, tx)).find((w) => w.id === walletId);
          if (!wallet || date < wallet.activatedOn) throw new Error("FX wallet inactive on selected date");
          const snapshot = await getFxAgentWalletSnapshot(wallet, getClientDate(req), tx);
          if (!snapshot.synchronized)
            throw new Error("Manual ledger changes detected; reconcile the FX agent before conversion");
          if (snapshot.latestOperationDate && date < snapshot.latestOperationDate)
            throw new Error("Cannot insert conversion before a later FX operation");
          const conversion = conversionPreview(usd, fx);
          if (toMoney(conversion.usd).gt(snapshot.state.usd)) throw new Error("Insufficient USD in FX wallet");
          const inserted = await tx.execute(sql`
          INSERT INTO factory_fx_agent_wallet_operations
          (company_id,wallet_id,effective_date,kind,source_currency,source_amount,
           target_currency,target_amount,rate_usd_per_eur,source_book_usd,request_key,narration,created_by)
          VALUES (${cid},${walletId},${date},'USD_TO_EUR','USD',${conversion.usd},
            'EUR',${conversion.eur},${conversion.rate},${conversion.usd},${key},
            ${String(req.body?.narration || "").slice(0, 500)},${req.session.username || "unknown"})
          RETURNING id`);
          await refreshWalletRevaluationsForSessionTx(tx, req.session, cid, walletId);
          return { id: Number(inserted.rows[0].id), conversion, replayed: false };
        });
        res.status(201).json(saved);
      } catch (error) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
