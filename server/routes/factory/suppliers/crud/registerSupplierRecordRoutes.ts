// Extracted from ./suppliers.ts
import type { Express, Request, Response } from "express";
import { parseId } from "../../../../lib/parseId";
import { getErrorMessage } from "../../../../lib/httpHandlers";
import { z } from "zod";
import {
  emptyBody,
  emptyQuery,
  stringIdParams,
  validateRequest,
  type RequestSchemas,
} from "../../../../lib/validateRequest";
import {
  createFactorySupplierTx,
  factorySupplierUpdateSchema,
  parseFactorySupplierOpening,
  updateFactorySupplierTx,
} from "./factorySupplierWrites";
import { logger } from "../../../../lib/logger";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { factorySuppliers, insertFactorySupplierSchema } from "@shared/schema";
import { eq, and, asc, count } from "drizzle-orm";
import { sendBoundedList } from "../../../../lib/sqlListPage";
import { factorySupplierActor, sendFactorySupplierWriteError } from "./suppliersHelpers";

// The create and update paths still re-parse with the insert schema
// (factorySupplierWrites.ts); these add unknown-field rejection. companyId
// comes from the session on create. parseId() still checks the ids.
const createSupplierInput = {
  query: emptyQuery,
  body: insertFactorySupplierSchema.omit({ companyId: true }).strict(),
} satisfies RequestSchemas;

const updateSupplierInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: factorySupplierUpdateSchema
    .extend({
      id: z.unknown().optional(), // sent by client/src/pages/factory/factory-suppliers (SupplierPatch); not used
    })
    .strict(),
} satisfies RequestSchemas;

export const supplierActionInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

const supplierOpeningInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({ openingBalance: z.union([z.string(), z.number()]).nullable().optional() }),
} satisfies RequestSchemas;

export function registerSupplierRecordRoutes(app: Express) {
  app.get("/api/factory/suppliers", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const scope = eq(factorySuppliers.companyId, companyId);
      return await sendBoundedList(req, res, {
        rows: (limit, offset) =>
          db
            .select()
            .from(factorySuppliers)
            .where(scope)
            .orderBy(asc(factorySuppliers.name), asc(factorySuppliers.id))
            .limit(limit)
            .offset(offset),
        count: async () => (await db.select({ n: count() }).from(factorySuppliers).where(scope))[0]?.n ?? 0,
      });
    } catch (error: unknown) {
      logger.error("Error fetching factory suppliers:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.post(
    "/api/factory/suppliers",
    requireAuth,
    validateRequest(createSupplierInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const supplier = await db.transaction((tx) =>
          createFactorySupplierTx(tx, companyId, req.body, factorySupplierActor(req))
        );
        res.json(supplier);
      } catch (error: unknown) {
        logger.error("Error creating factory supplier:", { error: error });
        sendFactorySupplierWriteError(res, error, 400);
      }
    }
  );

  app.patch(
    "/api/factory/suppliers/:id",
    requireAuth,
    validateRequest(updateSupplierInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const id = parseId(req.params.id);

        if (id === null) return res.status(400).json({ message: "Invalid id" });
        // Wave 16 (B): only the supplier's own editable fields, under the
        // history rules, audited in the transaction (the raw body used to be
        // written as is, any column included).
        const updates = factorySupplierUpdateSchema.parse(req.body ?? {});
        const updated = await db.transaction((tx) =>
          updateFactorySupplierTx(tx, companyId, id, updates, factorySupplierActor(req))
        );

        if (!updated) return res.status(404).json({ message: "Supplier not found" });
        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error updating factory supplier:", { error: error });
        sendFactorySupplierWriteError(res, error, 400);
      }
    }
  );

  app.delete(
    "/api/factory/suppliers/:id",
    requireAuth,
    validateRequest(supplierActionInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const id = parseId(req.params.id);

        if (id === null) return res.status(400).json({ message: "Invalid id" });
        const [updated] = await db
          .update(factorySuppliers)
          .set({ isActive: false, updatedAt: new Date() })
          .where(and(eq(factorySuppliers.id, id), eq(factorySuppliers.companyId, companyId)))
          .returning();

        if (!updated) return res.status(404).json({ message: "Supplier not found" });
        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error deleting factory supplier:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.patch(
    "/api/factory/suppliers/:id/reactivate",
    requireAuth,
    validateRequest(supplierActionInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: "Invalid id" });
        const [updated] = await db
          .update(factorySuppliers)
          .set({ isActive: true, updatedAt: new Date() })
          .where(and(eq(factorySuppliers.id, id), eq(factorySuppliers.companyId, companyId)))
          .returning();
        if (!updated) return res.status(404).json({ message: "Supplier not found" });
        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error reactivating factory supplier:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Overwrite a factory supplier's opening balance
  app.patch(
    "/api/factory/suppliers/:id/opening-balance",
    requireAuth,
    validateRequest(supplierOpeningInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const id = parseId(req.params.id);

        if (id === null) return res.status(400).json({ message: "Invalid id" });
        if (isNaN(id)) return res.status(400).json({ message: "Invalid supplier id" });

        const { openingBalance } = req.body;
        if (openingBalance === undefined || openingBalance === null || openingBalance === "") {
          return res.status(400).json({ message: "openingBalance is required" });
        }

        const updated = await db.transaction((tx) =>
          updateFactorySupplierTx(
            tx,
            companyId,
            id,
            { openingBalance: parseFactorySupplierOpening(openingBalance) },
            factorySupplierActor(req)
          )
        );
        if (!updated) return res.status(404).json({ message: "Supplier not found" });

        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error updating supplier opening balance:", { error: error });
        sendFactorySupplierWriteError(res, error, 500);
      }
    }
  );
}
