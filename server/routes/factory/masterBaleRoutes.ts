import type { Express, Request, Response } from "express";
import { requireAuth } from "../../auth";
import { emptyQuery, idParams, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { HttpError } from "../../lib/httpError";
import { logger } from "../../lib/logger";
import {
  ActiveCompanyPermissionContextError,
  getActiveCompanyPermissionContext,
} from "../../services/security/activeCompanyPermissionContext";
import { masterBaleCreateBody, masterBaleEditBody, masterBaleListQuery, masterBaleOptionsQuery } from "@shared/factoryMasterBaleContracts";
import {
  assertMasterBaleAccess, createMasterBale, editMasterBale, listMasterBaleOptions, listMasterBales,
} from "../../services/factory/masterBaleManagement";

const listInput = { query: masterBaleListQuery } satisfies RequestSchemas;
const optionsInput = { query: masterBaleOptionsQuery } satisfies RequestSchemas;
const createInput = { query: emptyQuery, body: masterBaleCreateBody } satisfies RequestSchemas;
const editInput = { params: idParams, query: emptyQuery, body: masterBaleEditBody } satisfies RequestSchemas;

function fail(res: Response, error: unknown) {
  if (error instanceof ActiveCompanyPermissionContextError) {
    return res.status(error.status).json({ message: error.message, code: error.code });
  }
  if (error instanceof HttpError) return res.status(error.statusCode).json({ message: error.message });
  logger.error("Master bale management failed", { error });
  return res.status(500).json({ message: "Unable to complete master bale operation." });
}

async function context(req: Request, expectedCompanyId: number, write = false) {
  const ctx = await getActiveCompanyPermissionContext(req);
  assertMasterBaleAccess(ctx, expectedCompanyId, write);
  return ctx;
}

export function registerFactoryMasterBaleRoutes(app: Express) {
  app.get("/api/factory/master-bales/options", requireAuth, validateRequest(optionsInput), async (req, res) => {
    try {
      const { query } = validatedInput(req, optionsInput);
      const ctx = await context(req, query.expectedCompanyId);
      res.set("Cache-Control", "private, no-store");
      return res.json(await listMasterBaleOptions(ctx));
    } catch (error) {
      return fail(res, error);
    }
  });

  app.get("/api/factory/master-bales", requireAuth, validateRequest(listInput), async (req, res) => {
    try {
      const { query } = validatedInput(req, listInput);
      const ctx = await context(req, query.expectedCompanyId);
      res.set("Cache-Control", "private, no-store");
      return res.json(await listMasterBales(ctx, query));
    } catch (error) {
      return fail(res, error);
    }
  });

  app.post("/api/factory/master-bales", requireAuth, validateRequest(createInput), async (req, res) => {
    try {
      const { body } = validatedInput(req, createInput);
      const ctx = await context(req, body.expectedCompanyId, true);
      return res.status(201).json(await createMasterBale(ctx, body, req.session.username || ctx.userId));
    } catch (error) {
      return fail(res, error);
    }
  });

  app.patch("/api/factory/master-bales/:id", requireAuth, validateRequest(editInput), async (req, res) => {
    try {
      const { params, body } = validatedInput(req, editInput);
      const ctx = await context(req, body.expectedCompanyId, true);
      return res.json(await editMasterBale(ctx, params.id, body, req.session.username || ctx.userId));
    } catch (error) {
      return fail(res, error);
    }
  });
}
