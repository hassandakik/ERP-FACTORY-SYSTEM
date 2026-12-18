import { fundEurWallet } from "../../../services/factory/fxWalletFunding";
import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../../auth";
import { getClientDate } from "../../../lib/dateUtils";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { validateRequest, emptyQuery, stringParam } from "../../../lib/validateRequest";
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
        const result = await fundEurWallet(cid, walletId, today, req.body, req.session, factorySessionActor(req));
        res.status(201).json(result);
      } catch (error) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
