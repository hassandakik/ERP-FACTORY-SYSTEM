/**
 * stockGroupsItemsRoutes: StockGrade endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { requireAuth, requireNonPOS } from "../../../auth";
import { insertStockGradeSchema } from "@shared/schema";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import {
  STOCK_GRADES,
  createStockTaxonomyEntry,
  deactivateStockTaxonomyEntry,
  listStockTaxonomy,
  updateStockTaxonomyEntry,
} from "../../../services/stockItems/stockTaxonomy";
import { answerStockItemRefusal, stockItemActor } from "../stockItemServiceAnswers";

// The handler sets companyId from the session.
const createStockGradeInput = {
  query: emptyQuery,
  body: insertStockGradeSchema.omit({ companyId: true }).strict(),
} satisfies RequestSchemas;

// The handler reads the id with parseInt.
const stockGradeIdParams = z.strictObject({ id: stringParam });

const updateStockGradeInput = {
  params: stockGradeIdParams,
  query: emptyQuery,
  body: z.strictObject({ name: z.string().optional(), active: z.boolean().optional() }),
} satisfies RequestSchemas;

const deleteStockGradeInput = {
  params: stockGradeIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerStockGradeRoutes(app: Express) {
  app.get("/api/stock-grades", requireAuth, async (req, res) => {
    try {
      res.json(
        await listStockTaxonomy(STOCK_GRADES, {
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
    "/api/stock-grades",
    requireAuth,
    requireNonPOS,
    validateRequest(createStockGradeInput),
    async (req, res) => {
      try {
        const created = await createStockTaxonomyEntry(STOCK_GRADES, {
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
    "/api/stock-grades/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(updateStockGradeInput),
    async (req, res) => {
      try {
        const updated = await updateStockTaxonomyEntry(STOCK_GRADES, {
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
    "/api/stock-grades/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(deleteStockGradeInput),
    async (req, res) => {
      try {
        res.json(
          await deactivateStockTaxonomyEntry(STOCK_GRADES, {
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

  // ── Stock Categories ─────────────────────────────────────────────────────────
}
