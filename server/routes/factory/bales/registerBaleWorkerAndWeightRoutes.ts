// Extracted from ./balesMaintenanceRoutes.ts
import type { Express, Request, Response } from "express";
import { parseMoneyInput } from "../../../lib/money";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { parseId } from "../../../lib/parseId";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { assignWorkerInput, bulkAssignWorkerInput, weightInput } from "./balesMaintenanceRoutesSchemas";
import { factoryWorkers } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { getSessionUserId } from "../../../lib/requestContext";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { assignWorkerToBales } from "../../../services/factory/bales/assignWorkerToBales";
import { assignBaleWorker } from "../../../services/factory/bales/assignBaleWorker";
import { correctBaleWeightTx } from "../../../services/factory/bales/correctBaleWeight";

export function registerBaleWorkerAndWeightRoutes(app: Express) {
  app.patch(
    "/api/factory/bales/:id/assign-worker",
    requireAuth,
    validateRequest(assignWorkerInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: "Invalid id" });
        const { workerId } = req.body;
        if (!workerId) return res.status(400).json({ message: "workerId is required" });
        const numericWorkerId = Number(workerId);
        if (!Number.isInteger(numericWorkerId) || numericWorkerId <= 0) {
          return res.status(400).json({ message: "Invalid workerId" });
        }
        const [worker] = await db
          .select({ fullName: factoryWorkers.fullName })
          .from(factoryWorkers)
          .where(
            and(
              eq(factoryWorkers.id, numericWorkerId),
              eq(factoryWorkers.companyId, companyId),
              eq(factoryWorkers.active, true)
            )
          )
          .limit(1);
        if (!worker) return res.status(400).json({ message: "Worker is inactive or belongs to another company" });

        const updated = await assignBaleWorker({ numericWorkerId, worker, id, companyId });

        if (!updated) return res.status(404).json({ message: "Bale not found" });
        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error assigning worker to bale:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  // ── Bulk assign worker to multiple bales (for stock entry history groups) ──
  app.patch(
    "/api/factory/bales/bulk-assign-worker",
    requireAuth,
    validateRequest(bulkAssignWorkerInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const { baleIds, workerId } = req.body;
        if (!Array.isArray(baleIds) || baleIds.length === 0)
          return res.status(400).json({ message: "baleIds array is required" });
        if (!workerId) return res.status(400).json({ message: "workerId is required" });
        const numericIds = [...new Set(baleIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
        if (numericIds.length === 0) return res.status(400).json({ message: "No valid bale IDs supplied" });
        const numericWorkerId = Number(workerId);
        if (!Number.isInteger(numericWorkerId) || numericWorkerId <= 0) {
          return res.status(400).json({ message: "Invalid workerId" });
        }
        const [worker] = await db
          .select({ fullName: factoryWorkers.fullName })
          .from(factoryWorkers)
          .where(
            and(
              eq(factoryWorkers.id, numericWorkerId),
              eq(factoryWorkers.companyId, companyId),
              eq(factoryWorkers.active, true)
            )
          )
          .limit(1);
        if (!worker) return res.status(400).json({ message: "Worker is inactive or belongs to another company" });

        const updatedIds = await assignWorkerToBales({ numericWorkerId, worker, companyId, numericIds });

        res.json({ updated: updatedIds.length, workerId: numericWorkerId });
      } catch (error: unknown) {
        logger.error("Error bulk-assigning worker:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  // ── Correct bale weight (cascades to load bales, invoice bales, order bales) ──
  app.patch(
    "/api/factory/bales/:id/weight",
    requireAuth,
    validateRequest(weightInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: "Invalid id" });

        const rawWeight = parseMoneyInput(req.body.weightKg)?.toNumber() ?? NaN;
        if (isNaN(rawWeight) || rawWeight <= 0) {
          return res.status(400).json({ message: "weightKg must be a positive number" });
        }
        const result = await db.transaction((tx) =>
          correctBaleWeightTx(tx, companyId, id, rawWeight, {
            userId: getSessionUserId(req),
            username: req.session.username || getSessionUserId(req),
          })
        );

        res.json({
          success: true,
          baleId: id,
          referenceNumber: result.bale.referenceNumber,
          oldWeight: result.oldWeight,
          newWeight: result.newWeight,
          updatedLoadBales: result.updatedLoadBales,
          updatedInvoiceBales: result.updatedInvoiceBales,
          updatedOrderBales: result.updatedOrderBales,
        });
      } catch (error: unknown) {
        logger.error("Error correcting bale weight:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
