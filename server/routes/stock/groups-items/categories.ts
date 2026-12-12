/**
 * stockGroupsItemsRoutes: StockCategory endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { requireAuth, requireNonPOS } from "../../../auth";
import { insertStockCategorySchema } from "@shared/schema";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import {
  STOCK_CATEGORIES,
  createStockTaxonomyEntry,
  deactivateStockTaxonomyEntry,
  listStockTaxonomy,
  updateStockTaxonomyEntry,
} from "../../../services/stockItems/stockTaxonomy";
import { answerStockItemRefusal, stockItemActor } from "../stockItemServiceAnswers";

// The handler sets companyId from the session.
const createStockCategoryInput = {
  query: emptyQuery,
  body: insertStockCategorySchema.omit({ companyId: true }).strict(),
} satisfies RequestSchemas;

// The handler reads the id with parseInt.
const stockCategoryIdParams = z.strictObject({ id: stringParam });

const updateStockCategoryInput = {
  params: stockCategoryIdParams,
  query: emptyQuery,
  body: z.strictObject({ name: z.string().optional(), active: z.boolean().optional() }),
} satisfies RequestSchemas;

const deleteStockCategoryInput = {
  params: stockCategoryIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerStockCategoryRoutes(app: Express) {
  app.get("/api/stock-categories", requireAuth, async (req, res) => {
    try {
      res.json(
        await listStockTaxonomy(STOCK_CATEGORIES, {
          companyId: req.session.currentCompanyId,
          includeInactive: req.query.includeInactive === "true",
        })
      );
    } catch (error: unknown) {
      if (answerStockItemRefusal(res, error)) return;
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.post(
    "/api/stock-categories",
    requireAuth,
    requireNonPOS,
    validateRequest(createStockCategoryInput),
    async (req, res) => {
      try {
        const created = await createStockTaxonomyEntry(STOCK_CATEGORIES, {
          companyId: req.session.currentCompanyId,
          body: req.body,
          actor: stockItemActor(req),
        });
        res.status(201).json(created);
      } catch (error: unknown) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.patch(
    "/api/stock-categories/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(updateStockCategoryInput),
    async (req, res) => {
      try {
        const updated = await updateStockTaxonomyEntry(STOCK_CATEGORIES, {
          companyId: req.session.currentCompanyId,
          idParam: req.params.id,
          body: req.body,
          actor: stockItemActor(req),
        });
        res.json(updated);
      } catch (error: unknown) {
        if (answerStockItemRefusal(res, error)) return;
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.delete(
    "/api/stock-categories/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(deleteStockCategoryInput),
    async (req, res) => {
      try {
        res.json(
          await deactivateStockTaxonomyEntry(STOCK_CATEGORIES, {
            companyId: req.session.currentCompanyId,
            idParam: req.params.id,
            actor: stockItemActor(req),
          })
        );
      } catch (error: unknown) {
        if (answerStockItemRefusal(res, error)) return;
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
