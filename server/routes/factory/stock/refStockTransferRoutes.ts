import type { Express, Request } from "express";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { companies, locations } from "@shared/schema";
import { factoryTransferConfirm, factoryTransferInput, factoryTransferReverse } from "@shared/factoryRefStockTransfer";
import { requireAuth } from "../../../auth";
import { db } from "../../../db";
import { phase9PosFollowUpCaptureActive } from "../../../edge/posOutbox";
import { requireFactoryTabAccess, isFactoryPrivilegedRole } from "../../../lib/factoryAccessControl";
import { HttpError } from "../../../lib/httpError";
import { positiveIntParam, validateRequest, validatedInput } from "../../../lib/validateRequest";
import { companyBusinessDate } from "../../../services/accounting/companyBusinessDate";
import { listFactoryRefTransfers, postFactoryRefTransfer } from "../../../services/factory/factoryRefStockTransfer";
import { publicTransferRow, validateFactoryRefTransfer } from "../../../services/factory/factoryRefTransferValidation";
import { getActiveCompanyPermissionContext } from "../../../services/security/activeCompanyPermissionContext";
import { assertTransactionCompanyScope } from "../../../services/security/transactionCompanyScope";
import { masterBaleRouteFailure } from "../master-bale/masterBaleRouteContext";

const BASE = "/api/factory/ref-stock-transfers";
const access = requireFactoryTabAccess("factory/vouchers", "hide_tab_vouchers_transfer");
const queryInput = { query: z.strictObject({ expectedCompanyId: positiveIntParam }) };
const previewInput = { body: factoryTransferInput };
const confirmInput = { body: factoryTransferConfirm };
const reverseInput = { body: factoryTransferReverse };

export async function factoryRefStockContext(req: Request, expectedCompanyId: number, write = false) {
  const ctx = await getActiveCompanyPermissionContext(req);
  if (ctx.companyId !== expectedCompanyId) throw new HttpError(409, "Company changed. Reopen the stock transfer.");
  if (!isFactoryPrivilegedRole(ctx.role) || ctx.assignedLocationId !== null || ctx.posViewOnly)
    throw new HttpError(403, "A factory administrator with access to both locations is required.");
  const [company] = await db.select({ id: companies.id }).from(companies)
    .where(and(eq(companies.id, ctx.companyId), eq(companies.companyType, "factory"))).limit(1);
  if (!company) throw new HttpError(403, "Factory company required.");
  if (write && phase9PosFollowUpCaptureActive())
    throw new HttpError(409, "REF transfers must be posted in the online factory system.");
  return ctx;
}

export function registerRefStockTransferRoutes(app: Express) {
  app.get(BASE + "/options", requireAuth, access, validateRequest(queryInput), async (req, res) => {
    try {
      const { query } = validatedInput(req, queryInput);
      const ctx = await factoryRefStockContext(req, query.expectedCompanyId);
      const result = await db.transaction(async tx => {
        await assertTransactionCompanyScope(tx, ctx.companyId);
        return {
          locations: await tx.select({ id: locations.id, name: locations.name }).from(locations)
            .where(and(eq(locations.companyId, ctx.companyId), eq(locations.active, true), isNull(locations.deletedAt)))
            .orderBy(asc(locations.name)),
          businessDate: await companyBusinessDate(ctx.companyId, tx),
        };
      });
      res.set("Cache-Control", "private, no-store").json(result);
    } catch (error) { return masterBaleRouteFailure(res, error); }
  });
  app.get(BASE, requireAuth, access, validateRequest(queryInput), async (req, res) => {
    try {
      const { query } = validatedInput(req, queryInput);
      const ctx = await factoryRefStockContext(req, query.expectedCompanyId);
      res.set("Cache-Control", "private, no-store").json(await db.transaction(tx => listFactoryRefTransfers(tx, ctx.companyId)));
    } catch (error) { return masterBaleRouteFailure(res, error); }
  });
  app.post(BASE + "/preview", requireAuth, access, validateRequest(previewInput), async (req, res) => {
    try {
      const { body } = validatedInput(req, previewInput);
      const ctx = await factoryRefStockContext(req, body.expectedCompanyId);
      const result = await db.transaction(async tx => {
        await assertTransactionCompanyScope(tx, ctx.companyId);
        const validation = await validateFactoryRefTransfer(tx, ctx.companyId, body, false);
        return validation.rows.map(publicTransferRow);
      });
      res.json(result);
    } catch (error) { return masterBaleRouteFailure(res, error); }
  });
  app.post(BASE + "/confirm", requireAuth, access, validateRequest(confirmInput), async (req, res) => {
    try {
      const { body } = validatedInput(req, confirmInput);
      const ctx = await factoryRefStockContext(req, body.expectedCompanyId, true);
      const actor = { userId: ctx.userId, username: String(req.session.username || ctx.userId) };
      res.json(await db.transaction(tx => postFactoryRefTransfer(tx, ctx.companyId, body, actor)));
    } catch (error) { return masterBaleRouteFailure(res, error); }
  });
  app.post(BASE + "/reverse", requireAuth, access, validateRequest(reverseInput), async (req, res) => {
    try {
      const { body } = validatedInput(req, reverseInput);
      const ctx = await factoryRefStockContext(req, body.expectedCompanyId, true);
      if (!/^ST-[0-9a-f-]{36}$/i.test(body.voucherNumber)) throw new HttpError(400, "Select an original REF transfer.");
      const actor = { userId: ctx.userId, username: String(req.session.username || ctx.userId) };
      // The reversal service derives all locations, REF codes and values from
      // the original immutable server record, never from client data.
      res.json(await db.transaction(tx => postFactoryRefTransfer(tx, ctx.companyId, {
        expectedCompanyId: ctx.companyId, requestId: body.voucherNumber.slice(3),
        sourceLocationId: 0, destinationLocationId: 0, references: [],
      }, actor, body.voucherNumber)));
    } catch (error) { return masterBaleRouteFailure(res, error); }
  });
}
