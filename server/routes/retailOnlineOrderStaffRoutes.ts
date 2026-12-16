import type { Express, Request, Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../auth";
import { pool } from "../db";
import { emptyQuery, validateRequest, validatedInput } from "../lib/validateRequest";
import {
  getActiveCompanyPermissionContext,
  ActiveCompanyPermissionContextError,
} from "../services/security/activeCompanyPermissionContext";
import { mayManageOnlineOrders, readOnlineOrderInbox } from "../services/retail/onlineOrderStaffInbox";
import { decideOnlineOrder } from "../services/retail/onlineOrders";
import { staffOrderQuery, staffOrderDecision } from "@shared/retailOnlineOrderStaffContract";
import { requireRetailCompany } from "./retailCompanyGuard";

const listInput = { query: staffOrderQuery };
const decisionInput = {
  query: emptyQuery,
  params: z.strictObject({ id: z.string().uuid() }),
  body: staffOrderDecision,
};

async function staffContext(req: Request, res: Response) {
  const company = await requireRetailCompany(req, res);
  if (!company) return null;
  const context = await getActiveCompanyPermissionContext(req);
  if (!mayManageOnlineOrders(context, company)) {
    res.sendStatus(403);
    return null;
  }
  return context;
}

function sendStaffError(error: unknown, res: Response) {
  if (error instanceof ActiveCompanyPermissionContextError) return res.sendStatus(error.status);
  if (error instanceof Error && error.message === "Order unavailable or expired") {
    return res
      .status(409)
      .json({
        code: "ORDER_UNAVAILABLE",
        message: "Order is no longer available for this decision. Refresh the inbox.",
      });
  }
  return res.status(503).json({ code: "ORDER_INBOX_UNAVAILABLE" });
}

export function registerRetailOnlineOrderStaffRoutes(app: Express) {
  app.get(
    "/api/retail/online-orders",
    requireAuth,
    requireRole("Owner", "Admin"),
    validateRequest(listInput),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      try {
        const context = await staffContext(req, res);
        if (!context) return;
        return res.json(await readOnlineOrderInbox(pool, context.companyId, validatedInput(req, listInput).query));
      } catch (error) {
        return sendStaffError(error, res);
      }
    }
  );
  app.post(
    "/api/retail/online-orders/:id/decision",
    requireAuth,
    requireRole("Owner", "Admin"),
    validateRequest(decisionInput),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      try {
        const context = await staffContext(req, res);
        if (!context) return;
        const { params, body } = validatedInput(req, decisionInput);
        return res.json(
          await decideOnlineOrder(pool, context.companyId, params.id, context.userId, body.decision, body.reason)
        );
      } catch (error) {
        return sendStaffError(error, res);
      }
    }
  );
}
