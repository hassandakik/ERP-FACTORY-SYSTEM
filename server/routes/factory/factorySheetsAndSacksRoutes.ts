import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { pool } from "../../db";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { requireAuth } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { createItemInput, stockMoveInput, updateItemInput } from "./factorySheetsAndSacksRoutesSchemas";
import { getFactoryCompanyId, hasWriteAccess, insertLog } from "./factorySheetsAndSacksRoutesHelpers";
import { itemNumbersStep1, stockMoveRequestStep1 } from "./factorySheetsAndSacksRoutesSteps";
import { registerFactorySheetsAndSacksRoutesPart1 } from "./factorySheetsAndSacksRoutesPart1";
import { registerFactorySheetsAndSacksRoutesPart2 } from "./factorySheetsAndSacksRoutesPart2";

export { insertLog };

const SELECT_COLS = `
  id, company_id AS "companyId", type, name, size,
  quantity, unit_price AS "unitPrice",
  pack_qty AS "packQty", pcs_per_pack AS "pcsPerPack",
  row_color AS "rowColor",
  notes, created_at AS "createdAt"
`;

export function registerFactorySheetsAndSacksRoutes(app: Express) {
  registerFactorySheetsAndSacksRoutesPart1(app);

  // ── GET /api/factory/sheets-sacks ─────────────────────────────────────────
  app.get("/api/factory/sheets-sacks", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getFactoryCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const { rows } = await pool.query(
        `SELECT ${SELECT_COLS}
         FROM factory_sheets_sacks
         WHERE company_id = $1
         ORDER BY type, name`,
        [companyId]
      );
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
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        if (!(await hasWriteAccess(req, companyId))) return res.status(403).json({ message: "Access denied" });

        const { type, name, size, quantity, unitPrice, packQty, pcsPerPack, rowColor, notes } = req.body;
        if (!name || !type) return res.status(400).json({ message: "name and type are required" });

        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const { rows } = await client.query(
            `INSERT INTO factory_sheets_sacks
             (company_id, type, name, size, quantity, unit_price, pack_qty, pcs_per_pack, row_color, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           RETURNING ${SELECT_COLS}`,
            [
              companyId,
              type,
              name,
              size || null,
              quantity || 0,
              unitPrice || 0,
              packQty != null ? parseInt(packQty) : null,
              pcsPerPack != null ? parseInt(pcsPerPack) : null,
              rowColor || null,
              notes || null,
            ]
          );
          const item = rows[0];
          const pcs = parseInt(quantity) || 0;
          if (pcs > 0) {
            await insertLog(
              client,
              companyId,
              item.id,
              name,
              type,
              "IN",
              pcs,
              packQty != null ? parseInt(packQty) : null,
              unitPrice,
              "Initial stock"
            );
          }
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
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        if (!(await hasWriteAccess(req, companyId))) return res.status(403).json({ message: "Access denied" });

        const { type, name, size, quantity, unitPrice, packQty, pcsPerPack, rowColor, notes } = req.body;

        const step1 = itemNumbersStep1(res, { quantity, unitPrice, packQty, pcsPerPack });
        if (step1.done) return step1.value;
        const { quantityParam, unitPriceParam, packQtyParam, pcsPerPackParam } = step1;

        const { rows } = await pool.query(
          `UPDATE factory_sheets_sacks
         SET type         = COALESCE($1, type),
             name         = COALESCE($2, name),
             size         = $3,
             quantity     = COALESCE($4, quantity),
             unit_price   = COALESCE($5, unit_price),
             pack_qty     = $6,
             pcs_per_pack = $7,
             row_color    = $8,
             notes        = $9
         WHERE id = $10 AND company_id = $11
         RETURNING ${SELECT_COLS}`,
          [
            type || null,
            name || null,
            size || null,
            quantityParam,
            unitPriceParam,
            packQtyParam,
            pcsPerPackParam,
            rowColor || null,
            notes || null,
            id,
            companyId,
          ]
        );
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

          const { rows } = await client.query(
            `UPDATE factory_sheets_sacks
           SET quantity = $1, pack_qty = $2
           WHERE id = $3 AND company_id = $4
           RETURNING ${SELECT_COLS}`,
            [newQty, newPackQty, id, companyId]
          );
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

          const { rows } = await client.query(
            `UPDATE factory_sheets_sacks
           SET quantity = $1, pack_qty = $2
           WHERE id = $3 AND company_id = $4
           RETURNING ${SELECT_COLS}`,
            [newQty, newPackQty, id, companyId]
          );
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

  registerFactorySheetsAndSacksRoutesPart2(app);
}
