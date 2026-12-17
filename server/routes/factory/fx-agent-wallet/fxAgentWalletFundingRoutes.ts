import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../../auth";
import { getClientDate } from "../../../lib/dateUtils";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { validateRequest, emptyQuery, stringParam } from "../../../lib/validateRequest";
import { toMoney } from "../../../lib/money";
import { fundFxAgentWalletEur } from "../../../services/factory/fxAgentWalletFunding";
import { factorySessionActor } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { company, ROLES } from "./fxAgentWalletRoutesHelpers";

const amount = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/);
const input = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: z
    .strictObject({
      usd: amount,
      eur: amount,
      sourceId: z.number().int().positive().optional(),
      voucherId: z.number().int().positive().optional(),
      requestKey: z.string().regex(/^[A-Za-z0-9._:-]{8,80}$/),
    })
    .refine((v) => Boolean(v.sourceId) !== Boolean(v.voucherId), "Provide a source or an existing payment"),
};

export function registerFxAgentWalletFundingRoutes(app: Express) {
  app.post(
    "/api/factory/fx-agent-wallets/:id/fund-eur",
    requireAuth,
    requireRole(...ROLES),
    validateRequest(input),
    async (req, res) => {
      try {
        const cid = company(req),
          walletId = Number(req.params.id),
          today = getClientDate(req);
        const { sourceId, voucherId, requestKey } = req.body;
        const usd = toMoney(req.body.usd),
          eur = toMoney(req.body.eur);
        if (!cid || !Number.isSafeInteger(walletId) || walletId <= 0 || usd.lte(0) || eur.lte(0))
          throw new Error("Positive USD and EUR amounts and a valid wallet are required");
        const result = await fundFxAgentWalletEur({
          companyId: cid,
          walletId,
          today,
          usd,
          eur,
          sourceId,
          voucherId,
          requestKey,
          actor: factorySessionActor(req),
          session: req.session,
        });
        res.status(201).json(result);
      } catch (error) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
