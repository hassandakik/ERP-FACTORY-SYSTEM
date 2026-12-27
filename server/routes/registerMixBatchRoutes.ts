// Extracted from ./productionRawStockRoutes.ts
import type { Express } from "express";
import { getErrorMessage, sendHttpError } from "../lib/httpHandlers";
import { logger } from "../lib/logger";
import { db } from "../db";
import { storage } from "../storage";
import { requireAuth, requireNonPOS } from "../auth";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../lib/validateRequest";
import { createMixBatch, mixBatchSourceKinds } from "../services/mixBatchCreation";
import { sendNoCompanySelected } from "../lib/noCompanySelected";

/** parseInt / parseMoneyInput read numbers and numeric strings. */
const numberOrString = z.union([z.number(), z.string()]);

const createMixBatchInput = {
  query: emptyQuery,
  body: z.strictObject({
    // Checked against the session company by the handler.
    companyId: numberOrString.nullable().optional(),
    sources: z
      .array(z.strictObject({ containerId: numberOrString, weightKg: numberOrString, costPerKg: numberOrString }))
      .nullable()
      .optional(),
    batchSources: z
      .array(z.strictObject({ sourceBatchId: numberOrString, weightKg: numberOrString }))
      .nullable()
      .optional(),
    name: z.string().nullable().optional(),
    batchCode: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

export function registerMixBatchRoutes(app: Express) {
  app.get("/api/mix-batches/:id", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return sendNoCompanySelected(res);
      }

      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ message: "Invalid mix batch ID" });
      }

      const batch = await storage.getMixBatchById(id, companyId);

      if (!batch) {
        return res.status(404).json({ message: "Mix batch not found" });
      }

      res.json(batch);
    } catch (error: unknown) {
      logger.error("Error fetching mix batch:", { error: error });
      sendHttpError(res, error);
    }
  });

  app.post("/api/mix-batches", requireAuth, requireNonPOS, validateRequest(createMixBatchInput), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      const userId = req.session.userId;
      if (!companyId || !userId) return res.status(400).json({ message: "No company or user session" });
      if (req.body?.companyId !== undefined && Number(req.body.companyId) !== companyId) {
        return res.status(403).json({
          message: "Access denied: Mix batch belongs to a different company",
        });
      }

      const { sources, batchSources, name, ...batchData } = req.body;

      const { hasSources, hasBatchSources } = mixBatchSourceKinds(sources, batchSources);

      if (!hasSources && !hasBatchSources) {
        return res.status(400).json({ message: "At least one container or batch source is required" });
      }

      const result = await db.transaction(async (tx) =>
        createMixBatch(tx, companyId, {
          sources,
          batchSources,
          hasSources,
          hasBatchSources,
          name,
          batchCode: batchData.batchCode,
          notes: batchData.notes,
        })
      );

      res.json(result);
    } catch (error: unknown) {
      logger.error("Error creating mix batch:", { error: error });
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}
