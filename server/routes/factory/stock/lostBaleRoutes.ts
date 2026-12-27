import type { Express } from "express";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { factoryBales, locations } from "@shared/schema";
import { factoryBaleStockActionInput, factoryLostBaleConfirm, factoryLostBaleInput } from "@shared/factoryLostBales";
import { requireAuth } from "../../../auth";
import { db } from "../../../db";
import { requireFactoryTabAccess } from "../../../lib/factoryAccessControl";
import { positiveIntParam, validateRequest, validatedInput } from "../../../lib/validateRequest";
import { markFactoryBalesLostTx, previewLostFactoryBales } from "../../../services/factory/factoryLostBales";
import { applyFactoryBaleStockActionTx } from "../../../services/factory/factoryBaleStockAction";
import { assertTransactionCompanyScope } from "../../../services/security/transactionCompanyScope";
import { masterBaleRouteFailure } from "../master-bale/masterBaleRouteContext";
import { factoryRefStockContext } from "./refStockTransferRoutes";

const LOST = "/api/factory/ref-stock-transfers/lost";
const ACTION = "/api/factory/bales/lookup/stock-actions";
const voucherAccess = requireFactoryTabAccess("factory/vouchers", "hide_tab_vouchers_transfer");
const barcodeAccess = requireFactoryTabAccess("factory/bales-hub", "hide_tab_bales_barcode");
const companyQuery = { query: z.strictObject({ expectedCompanyId: positiveIntParam }) };
const lostQuery = {
  query: z.strictObject({ expectedCompanyId: positiveIntParam, afterId: positiveIntParam.optional() }),
};
const previewInput = { body: factoryLostBaleInput };
const confirmInput = { body: factoryLostBaleConfirm };
const actionInput = { body: factoryBaleStockActionInput };

export function registerLostBaleRoutes(app: Express) {
  app.get(LOST, requireAuth, voucherAccess, validateRequest(lostQuery), async (req, res) => {
    try {
      const { query } = validatedInput(req, lostQuery);
      const ctx = await factoryRefStockContext(req, query.expectedCompanyId);
      const rows = await db.transaction(async (tx) => {
        await assertTransactionCompanyScope(tx, ctx.companyId);
        return tx
          .select({
            baleId: factoryBales.id,
            reference: factoryBales.referenceNumber,
            articleCode: factoryBales.articleCode,
            productName: factoryBales.productName,
            weightKg: factoryBales.weightKg,
            status: factoryBales.status,
            locationId: factoryBales.erpLocationId,
            locationName: locations.name,
          })
          .from(factoryBales)
          .leftJoin(
            locations,
            and(eq(locations.id, factoryBales.erpLocationId), eq(locations.companyId, ctx.companyId))
          )
          .where(
            and(
              eq(factoryBales.companyId, ctx.companyId),
              eq(factoryBales.status, "LOST"),
              isNull(factoryBales.deletedAt),
              gt(factoryBales.id, query.afterId ?? 0)
            )
          )
          .orderBy(asc(factoryBales.id))
          .limit(201);
      });
      res.set("Cache-Control", "private, no-store").json({
        rows: rows.slice(0, 200),
        nextAfterId: rows.length > 200 ? rows[199].baleId : null,
      });
    } catch (error) {
      return masterBaleRouteFailure(res, error);
    }
  });
  app.post(LOST + "/preview", requireAuth, voucherAccess, validateRequest(previewInput), async (req, res) => {
    try {
      const { body } = validatedInput(req, previewInput);
      const ctx = await factoryRefStockContext(req, body.expectedCompanyId);
      res.json(await db.transaction((tx) => previewLostFactoryBales(tx, ctx.companyId, body)));
    } catch (error) {
      return masterBaleRouteFailure(res, error);
    }
  });
  app.post(LOST + "/confirm", requireAuth, voucherAccess, validateRequest(confirmInput), async (req, res) => {
    try {
      const { body } = validatedInput(req, confirmInput);
      const ctx = await factoryRefStockContext(req, body.expectedCompanyId, true);
      const actor = { userId: ctx.userId, username: String(req.session.username || ctx.userId) };
      res.json(await db.transaction((tx) => markFactoryBalesLostTx(tx, ctx.companyId, body, actor)));
    } catch (error) {
      return masterBaleRouteFailure(res, error);
    }
  });
  app.get(ACTION + "/options", requireAuth, barcodeAccess, validateRequest(companyQuery), async (req, res) => {
    try {
      const { query } = validatedInput(req, companyQuery);
      const ctx = await factoryRefStockContext(req, query.expectedCompanyId);
      const result = await db.transaction(async (tx) => {
        await assertTransactionCompanyScope(tx, ctx.companyId);
        return tx
          .select({ id: locations.id, name: locations.name })
          .from(locations)
          .where(and(eq(locations.companyId, ctx.companyId), eq(locations.active, true), isNull(locations.deletedAt)))
          .orderBy(asc(locations.name));
      });
      res.set("Cache-Control", "private, no-store").json(result);
    } catch (error) {
      return masterBaleRouteFailure(res, error);
    }
  });
  app.post(ACTION, requireAuth, barcodeAccess, validateRequest(actionInput), async (req, res) => {
    try {
      const { body } = validatedInput(req, actionInput);
      const ctx = await factoryRefStockContext(req, body.expectedCompanyId, true);
      const actor = { userId: ctx.userId, username: String(req.session.username || ctx.userId) };
      res.json(await db.transaction((tx) => applyFactoryBaleStockActionTx(tx, ctx.companyId, body, actor)));
    } catch (error) {
      return masterBaleRouteFailure(res, error);
    }
  });
}
