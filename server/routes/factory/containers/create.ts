/**
 * factoryContainersRoutes: FactoryContainerCreate endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { errorFacts } from "@shared/errorFacts";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { getOrCreateLedgerAccount } from "../../../services/factory/helpers/factoryRecordHelpers";
import { FactoryFxRateRequiredError } from "../../../services/factory/factoryDocumentFxRate";
import { closedPeriodErrorResponse } from "../../../lib/closedPeriodError";
import { validateRequest } from "../../../lib/validateRequest";
import { prepareContainerCreate } from "./prepareContainerCreate";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import {
  createContainerInput,
  createFactoryContainerTx,
} from "../../../services/factory/containers/createFactoryContainer";

export function registerFactoryContainerCreateRoutes(app: Express) {
  app.post(
    "/api/factory/containers",
    requireAuth,
    validateRequest(createContainerInput),
    async (req: Request, res: Response) => {
      const _t = Date.now();
      const _uid = req.session.userId;
      const _cid = resolveActiveCompanyId(req) ?? undefined;
      try {
        const containerCreate = await prepareContainerCreate(_uid, _cid, req, res);
        if (containerCreate.done) return containerCreate.value;
        const { companyId, today, values } = containerCreate;

        // Ledger accounts the journals below may need are looked up (or created)
        // first; an account is master data, not a posting.
        const importCostAccId = await getOrCreateLedgerAccount(companyId, "FACTORY_IMPORT_COST", "Factory Import Cost");

        // Wave 7: the container, its daybook row, the goods journal FACTORY-IMPORT,
        // the freight journal FACTORY-FREIGHT and the commission journal
        // FACTORY-COMM-{container} commit together or not at all. Before, only the
        // container and its commission journal shared a transaction, so a failed
        // goods or freight journal left a container with part of its postings.
        const container = await db.transaction((tx) =>
          createFactoryContainerTx(tx, companyId, today, values, importCostAccId)
        );

        logger.info("factory container create succeeded", {
          module: "factoryContainers",
          action: "create",
          userId: _uid,
          companyId: _cid,
          containerId: container.id,
          durationMs: Date.now() - _t,
        });
        res.json(container);
      } catch (error: unknown) {
        logger.error("factory container create failed", {
          module: "factoryContainers",
          action: "create",
          userId: _uid,
          companyId: _cid,
          durationMs: Date.now() - _t,
          error,
        });
        logger.error("Error creating factory container:", { error: error });
        if (error instanceof FactoryFxRateRequiredError) return res.status(409).json(error.body);
        const closed = closedPeriodErrorResponse(error);
        if (closed) return res.status(closed.status).json(closed.body);
        const cause = ((error as { cause?: unknown })?.cause ?? error) as { code?: string; detail?: string };
        if (cause?.code === "23505" && cause?.detail?.includes("container_number")) {
          return res.status(409).json({
            message: "A container with this number already exists. Please use a different container number.",
            facts: errorFacts({ container: req.body?.containerNumber }),
          });
        }
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
