/**
 * Retail Wave 2 — physical stock-count sessions (Track D).
 *
 * Counting is a store-floor activity, so retail-company users (including the POS role) can
 * create sessions, scan, type quantities, flag recounts and move to review. Finalizing —
 * which writes `stock_count` inventory movements — and canceling require a non-POS role,
 * matching the stock-adjustment rule already enforced elsewhere.
 */
import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireNonPOS } from "../../auth";
import {
  emptyQuery,
  positiveIntParam,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../lib/validateRequest";
import {
  cancelRetailStockCount,
  finalizeRetailStockCount,
  loadRetailStockCountSession,
  moveRetailStockCountToReview,
  recountRetailStockCountLines,
  recordRetailStockCountEntry,
  updateRetailStockCountLine,
} from "../../services/retail/retail-stock-count/retailStockCount";
import { currentUserId } from "./retailPosContext";
import {
  registerRetailStockCountSessionRoutes,
  respondStockCountError,
  requireStockCountSessionCompany,
  sessionInput,
} from "./registerRetailStockCountSessionRoutes";

const lineSchema = z.strictObject({
  countedQuantity: z.coerce.number().finite().nonnegative().optional(),
  recountRequired: z.boolean().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

const finalizeSchema = z.strictObject({
  allowUncounted: z.boolean().optional(),
  confirmVariance: z.boolean().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

const lineInput = {
  params: z.strictObject({ id: positiveIntParam, lineId: positiveIntParam }),
  query: emptyQuery,
  body: lineSchema.optional(),
} satisfies RequestSchemas;
const reviewInput = sessionInput(z.strictObject({ notes: z.string().trim().max(2000).nullable().optional() }));
const recountInput = sessionInput(
  z.strictObject({
    lineIds: z.array(z.coerce.number().int().positive()).max(500).optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
);
const finalizeInput = sessionInput(finalizeSchema);
const cancelInput = sessionInput(z.strictObject({ reason: z.string().trim().max(500).nullable().optional() }));

export function registerRetailStockCountRoutes(app: Express): void {
  registerRetailStockCountSessionRoutes(app);

  app.patch(
    "/api/pos/retail/stock-counts/:id/lines/:lineId",
    requireAuth,
    validateRequest(lineInput),
    async (req, res) => {
      try {
        const companyId = await requireStockCountSessionCompany(req, res);
        if (!companyId) return;
        const { params } = validatedInput(req, lineInput);
        const sessionId = params.id;
        const lineId = params.lineId;
        const body = validatedInput(req, lineInput).body ?? {};
        if (body.countedQuantity !== undefined) {
          const session = await loadRetailStockCountSession(companyId, sessionId);
          if (!session) return res.status(404).json({ message: "Stock count session not found" });
          const line = session.lines.find((entry) => entry.id === lineId);
          if (!line) return res.status(404).json({ message: "Stock count line not found" });
          const entry = await recordRetailStockCountEntry({
            companyId,
            sessionId,
            userId: currentUserId(req),
            variantId: line.variantId,
            quantity: body.countedQuantity,
            mode: "set",
            note: body.notes ?? null,
          });
          if (body.recountRequired !== undefined) {
            await updateRetailStockCountLine({
              companyId,
              sessionId,
              lineId,
              userId: currentUserId(req),
              recountRequired: body.recountRequired,
              notes: body.notes ?? undefined,
            });
          }
          return res.json({ ...entry, recountRequired: body.recountRequired ?? line.recountRequired });
        }
        const result = await updateRetailStockCountLine({
          companyId,
          sessionId,
          lineId,
          userId: currentUserId(req),
          recountRequired: body.recountRequired,
          notes: body.notes,
        });
        res.json(result);
      } catch (error) {
        respondStockCountError(res, error);
      }
    }
  );

  app.post("/api/pos/retail/stock-counts/:id/review", requireAuth, validateRequest(reviewInput), async (req, res) => {
    try {
      const companyId = await requireStockCountSessionCompany(req, res);
      if (!companyId) return;
      const { params, body } = validatedInput(req, reviewInput);
      const sessionId = params.id;
      const notes = body?.notes;
      const result = await moveRetailStockCountToReview({
        companyId,
        sessionId,
        userId: currentUserId(req),
        notes: notes ?? null,
      });
      res.json({ ...result, session: await loadRetailStockCountSession(companyId, sessionId) });
    } catch (error) {
      respondStockCountError(res, error);
    }
  });

  app.post("/api/pos/retail/stock-counts/:id/recount", requireAuth, validateRequest(recountInput), async (req, res) => {
    try {
      const companyId = await requireStockCountSessionCompany(req, res);
      if (!companyId) return;
      const { params } = validatedInput(req, recountInput);
      const sessionId = params.id;
      const body = validatedInput(req, recountInput).body ?? {};
      const result = await recountRetailStockCountLines({
        companyId,
        sessionId,
        userId: currentUserId(req),
        lineIds: body.lineIds,
        notes: body.notes ?? null,
      });
      res.json({ ...result, session: await loadRetailStockCountSession(companyId, sessionId) });
    } catch (error) {
      respondStockCountError(res, error);
    }
  });

  app.post(
    "/api/pos/retail/stock-counts/:id/finalize",
    requireAuth,
    requireNonPOS,
    validateRequest(finalizeInput),
    async (req, res) => {
      try {
        const companyId = await requireStockCountSessionCompany(req, res);
        if (!companyId) return;
        const { params } = validatedInput(req, finalizeInput);
        const sessionId = params.id;
        const body = validatedInput(req, finalizeInput).body ?? {};
        const result = await finalizeRetailStockCount({
          companyId,
          sessionId,
          userId: currentUserId(req),
          allowUncounted: body.allowUncounted,
          confirmVariance: body.confirmVariance,
          notes: body.notes ?? null,
        });
        res
          .status(result.replayed ? 200 : 201)
          .json({ ...result, session: await loadRetailStockCountSession(companyId, sessionId) });
      } catch (error) {
        respondStockCountError(res, error);
      }
    }
  );

  app.post(
    "/api/pos/retail/stock-counts/:id/cancel",
    requireAuth,
    requireNonPOS,
    validateRequest(cancelInput),
    async (req, res) => {
      try {
        const companyId = await requireStockCountSessionCompany(req, res);
        if (!companyId) return;
        const { params, body } = validatedInput(req, cancelInput);
        const sessionId = params.id;
        const reason = body?.reason;
        const result = await cancelRetailStockCount({
          companyId,
          sessionId,
          userId: currentUserId(req),
          reason: reason ?? null,
        });
        res.json({ ...result, session: await loadRetailStockCountSession(companyId, sessionId) });
      } catch (error) {
        respondStockCountError(res, error);
      }
    }
  );
}
