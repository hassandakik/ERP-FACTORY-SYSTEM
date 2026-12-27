import type { Express, Request, Response } from "express";
import type { PoolClient } from "pg";
import type { z } from "zod";
import { getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { pool } from "../../../db";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import {
  createItemInput,
  stockMoveInput,
  updateItemInput,
} from "../../../services/factory/sheets-and-sacks/factorySheetsAndSacksRoutesSchemas";
import { getFactoryCompanyId, hasWriteAccess, insertLog } from "./factorySheetsAndSacksRoutesHelpers";
import { itemNumbersStep1, stockMoveRequestStep1 } from "./factorySheetsAndSacksRoutesSteps";
import { registerSheetsAndSacksLogRoute } from "./registerSheetsAndSacksLogRoute";
import { registerSheetsAndSacksDeleteRoute } from "./registerSheetsAndSacksDeleteRoute";
import {
  insertSheetsAndSacksItem,
  listSheetsAndSacksItems,
  updateSheetsAndSacksItem,
  writeSheetsAndSacksStock,
} from "../../../services/factory/sheets-and-sacks/factorySheetsAndSacksItemQueries";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export { insertLog };

/** Logs a new item's opening quantity as an "IN" movement when it is positive. */
async function logInitialSheetsAndSacksStock(
  client: PoolClient,
  companyId: number,
  itemId: number,
  body: z.infer<typeof createItemInput.body>
) {
  const { type, name, quantity, unitPrice, packQty } = body;
  const pcs = parseInt(quantity as string) || 0;
  if (pcs > 0) {
    await insertLog(
      client,
      companyId,
      itemId,
      name as string,
      type as string,
      "IN",
      pcs,
      packQty != null ? parseInt(packQty as string) : null,
      unitPrice,
      "Initial stock"
    );
  }
}

export function registerFactorySheetsAndSacksRoutes(app: Express) {
  registerSheetsAndSacksLogRoute(app);

  // ── GET /api/factory/sheets-sacks ─────────────────────────────────────────
  app.get("/api/factory/sheets-sacks", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getFactoryCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const { rows } = await listSheetsAndSacksItems(companyId);
      res.json(rows);
    } catch (err: unknown) {
      logger.error("GET /api/factory/sheets-sacks error:", { error: err });
      res.status(500).json({ message: getErrorMessage(err) || "Failed to fetch items" });
    }
  });

  // ── POST /api/factory/sheets-sacks ────────────────────────────────────────
  app.post(
    "/api/factory/sheets-sacks",
    requireAuth,
    validateRequest(createItemInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        if (!(await hasWriteAccess(req, companyId))) return res.status(403).json({ message: "Access denied" });

        const { type, name } = req.body;
        if (!name || !type) return res.status(400).json({ message: "name and type are required" });

        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const item = await insertSheetsAndSacksItem(client, companyId, req.body);
          await logInitialSheetsAndSacksStock(client, companyId, item.id, req.body);
          await client.query("COMMIT");
          res.status(201).json(item);
        } catch (e) {
          await client.query("ROLLBACK");
          throw e;
        } finally {
          client.release();
        }
      } catch (err: unknown) {
        logger.error("POST /api/factory/sheets-sacks error:", { error: err });
        res.status(500).json({ message: getErrorMessage(err) || "Failed to create item" });
      }
    }
  );

  // ── PATCH /api/factory/sheets-sacks/:id ──────────────────────────────────
  app.patch(
    "/api/factory/sheets-sacks/:id",
    requireAuth,
    validateRequest(updateItemInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        const id = parseInt(req.params.id);
        if (!companyId) return sendNoCompanySelected(res);
        if (!(await hasWriteAccess(req, companyId))) return res.status(403).json({ message: "Access denied" });

        const { quantity, unitPrice, packQty, pcsPerPack } = req.body;

        const step1 = itemNumbersStep1(res, { quantity, unitPrice, packQty, pcsPerPack });
        if (step1.done) return step1.value;
        const { rows } = await updateSheetsAndSacksItem(id, companyId, req.body, step1);
        if (rows.length === 0) return res.status(404).json({ message: "Item not found" });
        res.json(rows[0]);
      } catch (err: unknown) {
        logger.error("PATCH /api/factory/sheets-sacks/:id error:", { error: err });
        sendHttpError(res, err);
      }
    }
  );

  // ── PATCH /api/factory/sheets-sacks/:id/restock — add stock (IN) ─────────
  app.patch(
    "/api/factory/sheets-sacks/:id/restock",
    requireAuth,
    validateRequest(stockMoveInput),
    async (req: Request, res: Response) => {
      try {
        const step1 = await stockMoveRequestStep1(req, res, "Pieces to add must be > 0");
        if (step1.done) return step1.value;
        const { companyId, id, pieces, packs } = step1;

        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          // Lock row to prevent lost-update race conditions
          const { rows: existing } = await client.query(
            `SELECT quantity, pack_qty, name, type, unit_price
           FROM factory_sheets_sacks WHERE id = $1 AND company_id = $2 FOR UPDATE`,
            [id, companyId]
          );
          if (existing.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Item not found" });
          }

          const currentQty = toMoney(existing[0].quantity);
          const currentPackQty = existing[0].pack_qty != null ? parseInt(existing[0].pack_qty) : null;
          const unitPrice = toMoney(existing[0].unit_price);
          const newQty = currentQty.plus(pieces).toFixed();
          const newPackQty = packs != null && currentPackQty != null ? currentPackQty + packs : currentPackQty;

          const { rows } = await writeSheetsAndSacksStock(client, id, companyId, newQty, newPackQty);
          await insertLog(
            client,
            companyId,
            id,
            existing[0].name,
            existing[0].type,
            "IN",
            pieces,
            packs,
            unitPrice,
            req.body.notes || null
          );
          await client.query("COMMIT");
          res.json(rows[0]);
        } catch (e) {
          await client.query("ROLLBACK");
          throw e;
        } finally {
          client.release();
        }
      } catch (err: unknown) {
        logger.error("PATCH /api/factory/sheets-sacks/:id/restock error:", { error: err });
        res.status(500).json({ message: getErrorMessage(err) || "Failed to restock" });
      }
    }
  );

  // ── PATCH /api/factory/sheets-sacks/:id/deduct — reduce stock (OUT) ──────
  app.patch(
    "/api/factory/sheets-sacks/:id/deduct",
    requireAuth,
    validateRequest(stockMoveInput),
    async (req: Request, res: Response) => {
      try {
        const step1 = await stockMoveRequestStep1(req, res, "Pieces to deduct must be > 0");
        if (step1.done) return step1.value;
        const { companyId, id, pieces, packs } = step1;

        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          // Lock row to prevent lost-update race conditions
          const { rows: existing } = await client.query(
            `SELECT quantity, pack_qty, name, type, unit_price
           FROM factory_sheets_sacks WHERE id = $1 AND company_id = $2 FOR UPDATE`,
            [id, companyId]
          );
          if (existing.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Item not found" });
          }

          const currentQty = toMoney(existing[0].quantity);
          const currentPackQty = existing[0].pack_qty != null ? parseInt(existing[0].pack_qty) : null;
          const unitPrice = toMoney(existing[0].unit_price);
          const newQty = MoneyDecimal.max(0, currentQty.minus(pieces)).toFixed();
          const newPackQty =
            packs != null && currentPackQty != null ? Math.max(0, currentPackQty - packs) : currentPackQty;

          const { rows } = await writeSheetsAndSacksStock(client, id, companyId, newQty, newPackQty);
          await insertLog(
            client,
            companyId,
            id,
            existing[0].name,
            existing[0].type,
            "OUT",
            pieces,
            packs,
            unitPrice,
            req.body.notes || null
          );
          await client.query("COMMIT");
          res.json(rows[0]);
        } catch (e) {
          await client.query("ROLLBACK");
          throw e;
        } finally {
          client.release();
        }
      } catch (err: unknown) {
        logger.error("PATCH /api/factory/sheets-sacks/:id/deduct error:", { error: err });
        res.status(500).json({ message: getErrorMessage(err) || "Failed to deduct" });
      }
    }
  );

  registerSheetsAndSacksDeleteRoute(app);
}
