// Extracted from ./productionBaleRoutes.ts to keep that module under the source-size cap.
import type { SQL } from "drizzle-orm";
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { baleProducts, mixBatches, pressingBatches, productionBales } from "@shared/schema";
import { registerProductionBaleBatchRoutes } from "./registerProductionBaleBatchRoutes";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { sendBoundedList } from "../../lib/sqlListPage";

// Module-level bwip-js cache — loaded once on first barcode request, then reused.
// This avoids the cold-start latency of re-importing the library on every request.
type BwipJsModule = typeof import("bwip-js");

let _bwipjs: BwipJsModule | null = null;

export async function getBwipjs(): Promise<BwipJsModule> {
  if (!_bwipjs) {
    _bwipjs = await import("bwip-js");
  }
  return _bwipjs;
}

function pendingBaleList(scope: SQL | undefined) {
  return {
    rows: (limit: number, offset: number) =>
      db
        .select({
          bale: productionBales,
          product: baleProducts,
          mixBatch: mixBatches,
        })
        .from(productionBales)
        .leftJoin(baleProducts, eq(productionBales.productId, baleProducts.id))
        .leftJoin(mixBatches, eq(productionBales.mixBatchId, mixBatches.id))
        .where(scope)
        .orderBy(desc(productionBales.createdAt), desc(productionBales.id))
        .limit(limit)
        .offset(offset),
    count: () => db.$count(productionBales, scope),
  };
}

function pressingBatchList(companyId: number, scope: SQL | undefined) {
  return {
    count: () => db.$count(pressingBatches, scope),
    rows: async (limit: number, offset: number) => {
      const batches = await db
        .select({
          batch: pressingBatches,
          product: baleProducts,
          mixBatch: mixBatches,
        })
        .from(pressingBatches)
        .leftJoin(baleProducts, eq(pressingBatches.productId, baleProducts.id))
        .leftJoin(mixBatches, eq(pressingBatches.mixBatchId, mixBatches.id))
        .where(scope)
        .orderBy(desc(pressingBatches.createdAt), desc(pressingBatches.id))
        .limit(limit)
        .offset(offset);

      // Every listed batch's bales in one query, grouped by batch.
      const batchIds = batches.map((b) => b.batch.id);
      const allBales = batchIds.length
        ? await db
            .select()
            .from(productionBales)
            .where(and(inArray(productionBales.pressingBatchId, batchIds), eq(productionBales.companyId, companyId)))
            .orderBy(asc(productionBales.id))
        : [];
      const balesByBatch = new Map<number, (typeof allBales)[number][]>();
      for (const bale of allBales) {
        if (bale.pressingBatchId == null) continue;
        const list = balesByBatch.get(bale.pressingBatchId);
        if (list) list.push(bale);
        else balesByBatch.set(bale.pressingBatchId, [bale]);
      }
      return batches.map((b) => {
        const bales = balesByBatch.get(b.batch.id) ?? [];
        return {
          ...b,
          bales,
          pendingCount: bales.filter((bl) => bl.status === "PENDING").length,
          finalizedCount: bales.filter((bl) => bl.status !== "PENDING").length,
        };
      });
    },
  };
}

export function registerProductionBaleReadRoutes(app: Express) {
  // Production Bales API Routes
  app.get("/api/production-bales", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return sendNoCompanySelected(res);
      }

      const filters: { mixBatchId?: number; status?: string; category?: string; grade?: string } = {};
      if (req.query.mixBatchId) filters.mixBatchId = parseInt(req.query.mixBatchId as string);
      if (req.query.status) filters.status = req.query.status as string;
      if (req.query.category) filters.category = req.query.category as string;
      if (req.query.grade) filters.grade = req.query.grade as string;

      const bales = await storage.getAllProductionBales(companyId, filters);
      res.json(bales);
    } catch (error: unknown) {
      logger.error("Error fetching production bales:", { error: error });
      sendHttpError(res, error);
    }
  });

  registerProductionBaleBatchRoutes(app);

  app.get("/api/production-bales/pending", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);

      const scope = and(eq(productionBales.companyId, companyId), eq(productionBales.status, "PENDING"));
      await sendBoundedList(req, res, pendingBaleList(scope));
    } catch (error: unknown) {
      logger.error("Error fetching pending bales:", { error: error });
      sendHttpError(res, error);
    }
  });

  app.get("/api/production-bales/lookup/:barcode", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);

      const barcode = req.params.barcode.trim();

      const results = await db
        .select({
          bale: productionBales,
          product: baleProducts,
          mixBatch: mixBatches,
        })
        .from(productionBales)
        .leftJoin(baleProducts, eq(productionBales.productId, baleProducts.id))
        .leftJoin(mixBatches, eq(productionBales.mixBatchId, mixBatches.id))
        .where(
          and(
            eq(productionBales.companyId, companyId),
            or(eq(productionBales.barcodeValue, barcode), eq(productionBales.baleCode, barcode))
          )
        );

      if (results.length === 0) {
        return res.status(404).json({ message: "Bale not found" });
      }

      res.json(results[0]);
    } catch (error: unknown) {
      logger.error("Error looking up bale:", { error: error });
      sendHttpError(res, error);
    }
  });

  app.get("/api/pressing-batches", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);

      const scope = eq(pressingBatches.companyId, companyId);
      await sendBoundedList(req, res, pressingBatchList(companyId, scope));
    } catch (error: unknown) {
      logger.error("Error fetching pressing batches:", { error: error });
      sendHttpError(res, error);
    }
  });

  app.get("/api/pressing-batches/:id", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);

      const batchId = parseInt(req.params.id, 10);
      if (isNaN(batchId)) return res.status(400).json({ message: "Invalid batch ID" });

      const [batchRow] = await db
        .select({
          batch: pressingBatches,
          product: baleProducts,
          mixBatch: mixBatches,
        })
        .from(pressingBatches)
        .leftJoin(baleProducts, eq(pressingBatches.productId, baleProducts.id))
        .leftJoin(mixBatches, eq(pressingBatches.mixBatchId, mixBatches.id))
        .where(and(eq(pressingBatches.id, batchId), eq(pressingBatches.companyId, companyId)));

      if (!batchRow) return res.status(404).json({ message: "Pressing batch not found" });

      const bales = await db
        .select()
        .from(productionBales)
        .where(and(eq(productionBales.pressingBatchId, batchId), eq(productionBales.companyId, companyId)));

      res.json({
        ...batchRow,
        bales,
        pendingCount: bales.filter((b) => b.status === "PENDING").length,
        finalizedCount: bales.filter((b) => b.status !== "PENDING").length,
      });
    } catch (error: unknown) {
      logger.error("Error fetching pressing batch:", { error: error });
      sendHttpError(res, error);
    }
  });
}
