import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { sendHttpError } from "../../lib/httpHandlers";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { emptyQuery, validatedInput, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import {
  changeConnectorAccess,
  connectorOverview,
  switchConnector,
} from "../../services/hmdConnector/live/connectorAdministration";
import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";
import { requireFreshPasswordProof } from "../passkey/passkeyRoutesHelpers";

const switchInput = { query: emptyQuery, body: z.strictObject({ enabled: z.boolean() }) } satisfies RequestSchemas;
const accessInput = {
  query: emptyQuery,
  body: z.strictObject({ employeeId: z.string().min(1).max(128), enabled: z.boolean() }),
} satisfies RequestSchemas;

/** Opening something needs the password again. Closing it must work at once. */
function requirePasswordToOpen(req: Request, res: Response, next: NextFunction) {
  return req.body?.enabled === false ? next() : requireFreshPasswordProof(req, res, next);
}

/** Settings, AI assistant: the on/off switch and the people who may connect. */
export function registerAiConnectorRoutes(app: Express): void {
  app.get("/api/admin/ai-connector", requireAuth, requireRole("Admin"), async (req, res) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      res.json(await connectorOverview(companyId));
    } catch (error) {
      sendHttpError(res, error);
    }
  });

  app.post(
    "/api/admin/ai-connector/switch",
    requireAuth,
    requireRole("Admin"),
    requirePasswordToOpen,
    validateRequest(switchInput),
    async (req, res) => {
      try {
        const { enabled } = validatedInput(req, switchInput).body;
        await switchConnector(req.session.userId ?? "", enabled);
        res.json({ enabled });
      } catch (error) {
        sendHttpError(res, error);
      }
    }
  );

  app.post(
    "/api/admin/ai-connector/access",
    requireAuth,
    requireRole("Admin"),
    requirePasswordToOpen,
    validateRequest(accessInput),
    async (req, res) => {
      try {
        const { employeeId, enabled } = validatedInput(req, accessInput).body;
        await changeConnectorAccess(req, employeeId, enabled);
        res.json({ employeeId, enabled });
      } catch (error) {
        sendHttpError(res, error);
      }
    }
  );
}
