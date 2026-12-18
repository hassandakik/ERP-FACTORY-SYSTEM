import type { Express } from "express";
import { requireAuth } from "../../../auth";
import {
  emptyQuery,
  idParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import { masterBaleRouteContext as context, masterBaleRouteFailure as fail } from "./masterBaleRouteContext";
import { registerFactoryRefSacRoutes } from "./refSacRoutes";
import {
  masterBaleCreateBody,
  masterBaleEditBody,
  masterBaleListQuery,
  masterBaleOptionsQuery,
} from "@shared/factoryMasterBaleContracts";
import {
  createMasterBale,
  editMasterBale,
  listMasterBaleOptions,
  listMasterBales,
} from "../../../services/factory/masterBaleManagement";
import {
  listFilteredMasterBales,
  listMasterBaleFacet,
  parseMasterBaleHeaders,
} from "../../../services/factory/masterBaleHeaderRows";

const listInput = { query: masterBaleListQuery } satisfies RequestSchemas;
const optionsInput = { query: masterBaleOptionsQuery } satisfies RequestSchemas;
const createInput = { query: emptyQuery, body: masterBaleCreateBody } satisfies RequestSchemas;
const editInput = { params: idParams, query: emptyQuery, body: masterBaleEditBody } satisfies RequestSchemas;

export function registerFactoryMasterBaleRoutes(app: Express) {
  registerFactoryRefSacRoutes(app);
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
      // Column rules and facets run in SQL over the same authorized, toolbar-scoped master bales.
      const headers = parseMasterBaleHeaders(query);
      if (!headers) return res.status(400).json({ message: "Invalid master bale column filters" });
      res.set("Cache-Control", "private, no-store");
      if (headers.facet) return res.json(await listMasterBaleFacet(ctx, query, headers, headers.facet));
      return res.json(
        await (headers.active ? listFilteredMasterBales(ctx, query, headers) : listMasterBales(ctx, query))
      );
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
