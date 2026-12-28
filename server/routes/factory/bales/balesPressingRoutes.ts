/**
 * factoryBalesRoutes: BalesPressing endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { SQL } from "drizzle-orm";
import type { Express, Request, Response } from "express";
import { HttpError, getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { parseId } from "../../../lib/parseId";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { createAndPrintInput } from "./balesPressingRoutesSchemas";

import { writeDaybookEntry } from "../../../services/factory/helpers/factoryRecordHelpers";
import { factoryBaleProducts, factoryPressingBatches, factoryBales, factoryBaleSequences } from "@shared/schema";
import { eq, and, desc, inArray } from "drizzle-orm";
import { registerFactoryMixBatchRoutes } from "../mix-batches";
import { registerFactoryBaleExportRoutes } from "../bale-exports";
import { registerFactoryFxRatesRoutes } from "./factoryFxRatesRoutes";
import {
  registerBaleBatchCreationRoutes,
  QUANTITY_MESSAGE,
  parseBaleQuantity,
} from "./registerBaleBatchCreationRoutes";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendBoundedList } from "../../../lib/sqlListPage";
import { addFactoryBaleTx } from "../../../services/factory/factory-stock-writes/factoryBaleWrites";

function pressingBatchList(scope: SQL | undefined) {
  return {
    count: () => db.$count(factoryPressingBatches, scope),
    rows: async (limit: number, offset: number) => {
      const batches = await db
        .select({
          id: factoryPressingBatches.id,
          companyId: factoryPressingBatches.companyId,
          mixBatchId: factoryPressingBatches.mixBatchId,
          productId: factoryPressingBatches.productId,
          expectedCount: factoryPressingBatches.expectedCount,
          status: factoryPressingBatches.status,
          notes: factoryPressingBatches.notes,
          createdBy: factoryPressingBatches.createdBy,
          finalizedAt: factoryPressingBatches.finalizedAt,
          finalizedLocationId: factoryPressingBatches.finalizedLocationId,
          createdAt: factoryPressingBatches.createdAt,
          productName: factoryBaleProducts.name,
          productCode: factoryBaleProducts.code,
          articleCode: factoryBaleProducts.articleCode,
        })
        .from(factoryPressingBatches)
        .leftJoin(factoryBaleProducts, eq(factoryPressingBatches.productId, factoryBaleProducts.id))
        .where(scope)
        .orderBy(desc(factoryPressingBatches.createdAt), desc(factoryPressingBatches.id))
        .limit(limit)
        .offset(offset);

      // One query for every batch's bales, grouped in memory. The previous
      // implementation issued a `SELECT` per pressing batch inside Promise.all,
      // an N+1 pattern: a company with many open batches paid one round-trip
      // per batch on every list load.
      const batchIds = batches.map((batch) => batch.id);
      const balesForBatches =
        batchIds.length > 0
          ? await db
              .select()
              .from(factoryBales)
              .where(inArray(factoryBales.pressingBatchId, batchIds))
              .orderBy(factoryBales.referenceNumber)
          : [];

      const balesByBatchId = new Map<number, typeof balesForBatches>();
      for (const bale of balesForBatches) {
        if (bale.pressingBatchId == null) continue;
        const existing = balesByBatchId.get(bale.pressingBatchId);
        if (existing) {
          existing.push(bale);
        } else {
          balesByBatchId.set(bale.pressingBatchId, [bale]);
        }
      }

      return batches.map((batch) => {
        const balesForBatch = balesByBatchId.get(batch.id) ?? [];
        const pendingCount = balesForBatch.filter((b) => b.status === "PENDING_PRESSING").length;
        const finalizedCount = balesForBatch.filter((b) => b.status === "IN_STOCK").length;

        return { ...batch, pendingCount, finalizedCount, bales: balesForBatch };
      });
    },
  };
}

export function registerBalesPressingRoutes(app: Express) {
  registerFactoryMixBatchRoutes(app);
  registerFactoryBaleExportRoutes(app);
  registerFactoryFxRatesRoutes(app);
  app.post(
    "/api/factory/pressing/create-and-print",
    requireAuth,
    validateRequest(createAndPrintInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { productId, weightPerBale } = req.body;
        const quantity = parseBaleQuantity(req.body.quantity);
        if (!productId || !req.body.quantity || !weightPerBale) {
          return res.status(400).json({ message: "productId, quantity, and weightPerBale are required" });
        }
        if (quantity === null) return res.status(400).json({ message: QUANTITY_MESSAGE });

        const result = await db.transaction(async (tx) => {
          const [product] = await tx
            .select()
            .from(factoryBaleProducts)
            .where(and(eq(factoryBaleProducts.id, productId), eq(factoryBaleProducts.companyId, companyId)));

          if (!product) throw new HttpError(404, "Product not found");

          const [pressingBatch] = await tx
            .insert(factoryPressingBatches)
            .values({
              companyId,
              productId,
              expectedCount: quantity,
              status: "PENDING",
            })
            .returning();

          const [seqRecord] = await tx
            .select()
            .from(factoryBaleSequences)
            .where(eq(factoryBaleSequences.companyId, companyId))
            .for("update");

          let nextNumber: number;
          if (seqRecord) {
            nextNumber = seqRecord.nextNumber;
            await tx
              .update(factoryBaleSequences)
              .set({ nextNumber: nextNumber + quantity })
              .where(eq(factoryBaleSequences.id, seqRecord.id));
          } else {
            nextNumber = 200000;
            await tx.insert(factoryBaleSequences).values({
              companyId,
              nextNumber: 200000 + quantity,
            });
          }

          const bales = [];
          for (let i = 0; i < quantity; i++) {
            const refNum = `REF${String(nextNumber + i).padStart(6, "0")}`;
            const bale = await addFactoryBaleTx(tx, {
              companyId,
              pressingBatchId: pressingBatch.id,
              productId,
              baleCode: product.code,
              referenceNumber: refNum,
              articleCode: product.articleCode,
              productName: product.name,
              weightKg: String(weightPerBale),
              status: "PENDING_PRESSING",
            });
            bales.push(bale);
          }

          return { pressingBatchId: pressingBatch.id, bales };
        });

        const today = req.body.txDate || getClientDate(req);
        await writeDaybookEntry(db, {
          companyId,
          txDate: today,
          txType: "BALE_PRESSING",
          referenceId: result.pressingBatchId,
          referenceTable: "factory_pressing_batches",
          description: `Pressing batch created: ${result.bales?.length || 0} bales`,
        });

        res.json(result);
      } catch (error: unknown) {
        logger.error("Error creating pressing batch:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  registerBaleBatchCreationRoutes(app);

  // ───────────────────────────────────────────────
  // 8. Factory Pressing Batches
  // ───────────────────────────────────────────────

  app.get("/api/factory/pressing-batches", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const scope = eq(factoryPressingBatches.companyId, companyId);
      await sendBoundedList(req, res, pressingBatchList(scope));
    } catch (error: unknown) {
      logger.error("Error fetching pressing batches:", { error: error });
      sendHttpError(res, error);
    }
  });

  app.get("/api/factory/pressing-batches/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const id = parseId(req.params.id);

      if (id === null) return res.status(400).json({ message: "Invalid id" });

      const [batch] = await db
        .select()
        .from(factoryPressingBatches)
        .where(and(eq(factoryPressingBatches.id, id), eq(factoryPressingBatches.companyId, companyId)));

      if (!batch) return res.status(404).json({ message: "Pressing batch not found" });

      const bales = await db
        .select()
        .from(factoryBales)
        .where(eq(factoryBales.pressingBatchId, id))
        .orderBy(factoryBales.referenceNumber);

      res.json({ ...batch, bales });
    } catch (error: unknown) {
      logger.error("Error fetching pressing batch:", { error: error });
      sendHttpError(res, error);
    }
  });
}
