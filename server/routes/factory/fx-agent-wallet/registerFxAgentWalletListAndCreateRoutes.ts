// Extracted from ./fxAgentWalletRoutes.ts
import type { Express, Request, Response } from "express";
import { registerFactoryFxAgentSettlementRoutes } from "./fxAgentWalletSettlementRoutes";
import { registerFactoryFxAgentReversalRoutes } from "./fxAgentWalletReversalRoutes";
import { registerFactoryFxAgentStatementRoutes } from "./fxAgentWalletStatementRoutes";

import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { activateWalletInput } from "./fxAgentWalletRouteSchemas";
import { getClientDate } from "../../../lib/dateUtils";
import { getErrorMessage } from "../../../lib/httpHandlers";

import {
  fxAgentTablesExist,
  getFxAgentWalletSnapshot,
  loadFxAgentWallets,
} from "../../../services/factory/fxAgentWalletDb";
import { company, dateOf } from "./fxAgentWalletRoutesHelpers";
import { DATE, ROLES, configRate } from "../../../services/factory/fx-agent-wallet/fxAgentWalletHelpers";
import { createFxAgentWallet } from "../../../services/factory/fx-agent-wallet/createFxAgentWallet";
import { loadFxAgentWalletList } from "../../../services/factory/fx-agent-wallet/loadFxAgentWalletList";

export function registerFxAgentWalletListAndCreateRoutes(app: Express) {
  registerFactoryFxAgentSettlementRoutes(app);
  registerFactoryFxAgentReversalRoutes(app);
  registerFactoryFxAgentStatementRoutes(app);
  app.get("/api/factory/fx-agent-wallets", requireAuth, async (req: Request, res: Response) => {
    try {
      const cid = company(req);
      if (!cid) return res.status(400).json({ message: "Select a factory company" });
      if (!(await fxAgentTablesExist())) return res.json({ setupRequired: true, wallets: [], candidates: [] });
      const asOf =
        typeof req.query.asOf === "string" && DATE.test(req.query.asOf) ? req.query.asOf : getClientDate(req);
      const currentRate = await configRate(cid, asOf);
      const wallets = await loadFxAgentWallets(cid, asOf);
      const snapshots = await Promise.all(wallets.map((w) => getFxAgentWalletSnapshot(w, asOf, db, currentRate)));
      res.json(await loadFxAgentWalletList({ cid, asOf, currentRate, snapshots }));
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  app.post(
    "/api/factory/fx-agent-wallets",
    requireAuth,
    requireRole(...ROLES),
    validateRequest(activateWalletInput),
    async (req: Request, res: Response) => {
      try {
        const cid = company(req),
          accountId = Number(req.body?.ledgerAccountId),
          date = dateOf(req);
        if (!cid || !(await fxAgentTablesExist()))
          return res.status(409).json({ message: "FX wallet SQL migration required" });
        if (!Number.isSafeInteger(accountId) || accountId <= 0) throw new Error("Invalid ledger account");
        if (req.body?.confirmUsdSource !== true)
          throw new Error("Confirm this ledger currently represents USD funds held by the FX agent");
        const created = await createFxAgentWallet({ cid, accountId, date, sessionUsername: req.session.username });
        res.status(201).json(created);
      } catch (error) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
